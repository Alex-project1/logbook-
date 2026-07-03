import { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import * as https from "https";
import bcrypt from "bcrypt";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { signAdminToken } from "../../utils/jwt";
import { canManageUsers } from "../../utils/admin-access";

const loginSchema = z.object({
  login: z.string().min(1, "Логін обов'язковий"),
  password: z.string().min(1, "Пароль обов'язковий"),
});

function parseNumberQuery(value: unknown) {
  if (!value) return undefined;

  const numberValue = Number(value);

  if (!Number.isFinite(numberValue)) {
    return undefined;
  }

  return numberValue;
}

type AdminLoginLogsSortBy =
  | "createdAt"
  | "userName"
  | "login"
  | "roleCode"
  | "success"
  | "ipAddress"
  | "locationCountry"
  | "locationRegion"
  | "locationCity"
  | "locationIsp"
  | "userAgent";

const ADMIN_LOGIN_LOGS_SORT_BY_VALUES: AdminLoginLogsSortBy[] = [
  "createdAt",
  "userName",
  "login",
  "roleCode",
  "success",
  "ipAddress",
  "locationCountry",
  "locationRegion",
  "locationCity",
  "locationIsp",
  "userAgent",
];

function isAdminLoginLogsSortBy(value: string): value is AdminLoginLogsSortBy {
  return ADMIN_LOGIN_LOGS_SORT_BY_VALUES.includes(
    value as AdminLoginLogsSortBy,
  );
}

function buildAdminLoginLogOrderBy(
  sortBy: AdminLoginLogsSortBy,
  sortDir: "asc" | "desc",
): Prisma.AdminLoginLogOrderByWithRelationInput {
  switch (sortBy) {
    case "createdAt":
      return { createdAt: sortDir };
    case "userName":
      return { userName: sortDir };
    case "login":
      return { login: sortDir };
    case "roleCode":
      return { roleCode: sortDir };
    case "success":
      return { success: sortDir };
    case "ipAddress":
      return { ipAddress: sortDir };
    case "locationCountry":
      return { locationCountry: sortDir };
    case "locationRegion":
      return { locationRegion: sortDir };
    case "locationCity":
      return { locationCity: sortDir };
    case "locationIsp":
      return { locationIsp: sortDir };
    case "userAgent":
      return { userAgent: sortDir };
    default:
      return { createdAt: "desc" };
  }
}

function getClientIp(req: Request) {
  const forwardedFor = req.headers["x-forwarded-for"];

  if (typeof forwardedFor === "string" && forwardedFor.trim()) {
    return forwardedFor.split(",")[0]?.trim() || null;
  }

  if (Array.isArray(forwardedFor) && forwardedFor.length > 0) {
    return forwardedFor[0]?.split(",")[0]?.trim() || null;
  }

  const realIp = req.headers["x-real-ip"];

  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }

  if (Array.isArray(realIp) && realIp.length > 0) {
    return realIp[0]?.trim() || null;
  }

  return req.ip || req.socket.remoteAddress || null;
}

function getUserAgent(req: Request) {
  const userAgent = req.headers["user-agent"];

  return typeof userAgent === "string" && userAgent.trim()
    ? userAgent.trim()
    : null;
}


type LoginLocationData = {
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  isp: string | null;
};

type IpWhoIsResponse = {
  success?: boolean;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  timezone?: {
    id?: string | null;
  } | null;
  connection?: {
    isp?: string | null;
    org?: string | null;
  } | null;
  message?: string | null;
};

function emptyLocationData(): LoginLocationData {
  return {
    country: null,
    region: null,
    city: null,
    timezone: null,
    isp: null,
  };
}

function normalizeIpAddress(ipAddress?: string | null) {
  if (!ipAddress) return null;

  const value = ipAddress.trim();

  if (!value) return null;

  if (value.startsWith("::ffff:")) {
    return value.replace("::ffff:", "");
  }

  return value;
}

function isLocalOrPrivateIp(ipAddress?: string | null) {
  const ip = normalizeIpAddress(ipAddress);

  if (!ip) return true;

  if (ip === "::1" || ip === "127.0.0.1" || ip === "localhost") {
    return true;
  }

  if (ip.startsWith("10.")) return true;
  if (ip.startsWith("192.168.")) return true;

  const private172 = ip.match(/^172\.(\d+)\./);
  if (private172) {
    const secondPart = Number(private172[1]);
    if (secondPart >= 16 && secondPart <= 31) return true;
  }

  const lowerIp = ip.toLowerCase();
  if (lowerIp.startsWith("fc") || lowerIp.startsWith("fd") || lowerIp.startsWith("fe80:")) {
    return true;
  }

  return false;
}

function fetchJsonWithTimeout<T>(url: string, timeoutMs = 1500): Promise<T | null> {
  return new Promise((resolve) => {
    const request = https.get(url, { timeout: timeoutMs }, (response) => {
      if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) {
        response.resume();
        resolve(null);
        return;
      }

      let raw = "";

      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        raw += chunk;

        if (raw.length > 64_000) {
          request.destroy();
          resolve(null);
        }
      });

      response.on("end", () => {
        try {
          resolve(JSON.parse(raw) as T);
        } catch {
          resolve(null);
        }
      });
    });

    request.on("timeout", () => {
      request.destroy();
      resolve(null);
    });

    request.on("error", () => {
      resolve(null);
    });
  });
}

async function resolveIpLocation(ipAddress?: string | null): Promise<LoginLocationData> {
  const ip = normalizeIpAddress(ipAddress);

  if (!ip || isLocalOrPrivateIp(ip)) {
    return emptyLocationData();
  }

  try {
    const response = await fetchJsonWithTimeout<IpWhoIsResponse>(
      `https://ipwho.is/${encodeURIComponent(ip)}`,
    );

    if (!response?.success) {
      return emptyLocationData();
    }

    return {
      country: response.country?.trim() || null,
      region: response.region?.trim() || null,
      city: response.city?.trim() || null,
      timezone: response.timezone?.id?.trim() || null,
      isp:
        response.connection?.isp?.trim() ||
        response.connection?.org?.trim() ||
        null,
    };
  } catch (error) {
    console.error("resolveIpLocation error:", error);
    return emptyLocationData();
  }
}

async function writeAdminLoginLog(params: {
  userId?: number | null;
  login: string;
  userName?: string | null;
  roleCode?: string | null;
  success: boolean;
  failureReason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  try {
    const location = await resolveIpLocation(params.ipAddress);

    await prisma.adminLoginLog.create({
      data: {
        userId: params.userId ?? null,
        login: params.login,
        userName: params.userName ?? null,
        roleCode: params.roleCode ?? null,
        success: params.success,
        failureReason: params.failureReason ?? null,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        locationCountry: location.country,
        locationRegion: location.region,
        locationCity: location.city,
        locationTimezone: location.timezone,
        locationIsp: location.isp,
      },
    });
  } catch (error) {
    console.error("writeAdminLoginLog error:", error);
  }
}

export async function adminLogin(req: Request, res: Response) {
  const ipAddress = getClientIp(req);
  const userAgent = getUserAgent(req);

  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      await writeAdminLoginLog({
        login:
          typeof req.body?.login === "string" && req.body.login.trim()
            ? req.body.login.trim()
            : "—",
        success: false,
        failureReason: "VALIDATION_ERROR",
        ipAddress,
        userAgent,
      });

      return res.status(400).json({
        message: "Помилка валідації",
        errors: parsed.error.flatten(),
      });
    }

    const { login, password } = parsed.data;

    const user = await prisma.user.findUnique({
      where: {
        login,
      },
      include: {
        role: true,
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      await writeAdminLoginLog({
        userId: user?.id ?? null,
        login,
        userName: user?.name ?? null,
        roleCode: user?.role?.code ?? null,
        success: false,
        failureReason: !user ? "USER_NOT_FOUND" : "USER_INACTIVE",
        ipAddress,
        userAgent,
      });

      return res.status(401).json({
        message: "Невірний логін або пароль",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      await writeAdminLoginLog({
        userId: user.id,
        login: user.login,
        userName: user.name,
        roleCode: user.role.code,
        success: false,
        failureReason: "INVALID_PASSWORD",
        ipAddress,
        userAgent,
      });

      return res.status(401).json({
        message: "Невірний логін або пароль",
      });
    }

    const now = new Date();
    const location = await resolveIpLocation(ipAddress);

    await prisma.$transaction([
      prisma.user.update({
        where: {
          id: user.id,
        },
        data: {
          lastLoginAt: now,
          lastLoginIp: ipAddress,
          lastLoginUserAgent: userAgent,
          lastLoginCountry: location.country,
          lastLoginRegion: location.region,
          lastLoginCity: location.city,
          lastLoginTimezone: location.timezone,
          lastLoginIsp: location.isp,
        },
      }),
      prisma.adminLoginLog.create({
        data: {
          userId: user.id,
          login: user.login,
          userName: user.name,
          roleCode: user.role.code,
          success: true,
          ipAddress,
          userAgent,
          locationCountry: location.country,
          locationRegion: location.region,
          locationCity: location.city,
          locationTimezone: location.timezone,
          locationIsp: location.isp,
        },
      }),
    ]);

    const accessToken = signAdminToken({
      userId: user.id,
      login: user.login,
      roleCode: user.role.code,
    });

    return res.json({
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        login: user.login,
        email: user.email,
        role: {
          code: user.role.code,
          name: user.role.name,
        },
      },
    });
  } catch (error) {
    console.error("adminLogin error:", error);

    return res.status(500).json({
      message: "Внутрішня помилка сервера",
    });
  }
}

export async function adminMe(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({
        message: "Не авторизовано",
      });
    }

    const user = await prisma.user.findUnique({
      where: {
        id: req.user.id,
      },
      include: {
        role: true,
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      return res.status(401).json({
        message: "Користувача деактивовано",
      });
    }

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        login: user.login,
        email: user.email,
        role: {
          code: user.role.code,
          name: user.role.name,
        },
      },
    });
  } catch (error) {
    console.error("adminMe error:", error);

    return res.status(500).json({
      message: "Внутрішня помилка сервера",
    });
  }
}

export async function getAdminLoginLogs(req: Request, res: Response) {
  try {
    if (!canManageUsers(req)) {
      return res.status(403).json({
        message: "Недостатньо прав",
      });
    }

    const page = Math.max(parseNumberQuery(req.query.page) ?? 1, 1);
    const pageSizeRaw = parseNumberQuery(req.query.pageSize) ?? 20;
    const pageSize = Math.min(Math.max(pageSizeRaw, 10), 100);
    const userId = parseNumberQuery(req.query.userId);
    const search = req.query.search ? String(req.query.search).trim() : "";
    const sortByRaw = req.query.sortBy ? String(req.query.sortBy) : "createdAt";
    const sortBy: AdminLoginLogsSortBy = isAdminLoginLogsSortBy(sortByRaw)
      ? sortByRaw
      : "createdAt";
    const sortDir: "asc" | "desc" = req.query.sortDir === "asc" ? "asc" : "desc";

    const successRaw = req.query.success;
    const success =
      successRaw === "true" ? true : successRaw === "false" ? false : undefined;

    const where: any = {
      ...(userId ? { userId } : {}),
      ...(typeof success === "boolean" ? { success } : {}),
      ...(search
        ? {
            OR: [
              { login: { contains: search } },
              { userName: { contains: search } },
              { ipAddress: { contains: search } },
              { locationCountry: { contains: search } },
              { locationRegion: { contains: search } },
              { locationCity: { contains: search } },
              { locationIsp: { contains: search } },
            ],
          }
        : {}),
    };

    const [total, logs] = await Promise.all([
      prisma.adminLoginLog.count({ where }),
      prisma.adminLoginLog.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [
          buildAdminLoginLogOrderBy(sortBy, sortDir),
          { id: sortDir },
        ],
        include: {
          user: {
            select: {
              id: true,
              name: true,
              login: true,
              email: true,
              role: {
                select: {
                  code: true,
                  name: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return res.json({
      filters: {
        page,
        pageSize,
        userId: userId ?? null,
        search,
        success: success ?? null,
        sortBy,
        sortDir,
      },
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
      data: logs,
    });
  } catch (error) {
    console.error("getAdminLoginLogs error:", error);

    return res.status(500).json({
      message: "Внутрішня помилка сервера",
    });
  }
}
