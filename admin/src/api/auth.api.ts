import { http } from "./http";

export type AdminRoleCode = "super_admin" | "admin" | "viewer";

export type AdminUser = {
  id: number;
  name: string;
  login: string;
  email: string | null;
  role: {
    code: AdminRoleCode;
    name: string;
  };
};

export type LoginResponse = {
  accessToken: string;
  user: AdminUser;
};

export type AdminLoginLogSortBy =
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

export type AdminLoginLogFilters = {
  page?: number;
  pageSize?: number;
  sortBy?: AdminLoginLogSortBy;
  sortDir?: "asc" | "desc";
  userId?: number;
  search?: string;
  success?: boolean;
};

export type AdminLoginLogRow = {
  id: number;
  userId: number | null;
  login: string;
  userName: string | null;
  roleCode: string | null;
  success: boolean;
  failureReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  locationCountry: string | null;
  locationRegion: string | null;
  locationCity: string | null;
  locationTimezone: string | null;
  locationIsp: string | null;
  createdAt: string;
  user: AdminUser | null;
};

export type AdminLoginLogsResponse = {
  filters: {
    page: number;
    pageSize: number;
    userId: number | null;
    search: string;
    success: boolean | null;
    sortBy: AdminLoginLogSortBy;
    sortDir: "asc" | "desc";
  };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  data: AdminLoginLogRow[];
};

function buildLoginLogParams(filters: AdminLoginLogFilters) {
  const params: Record<string, string | number | boolean> = {};

  if (filters.page) params.page = filters.page;
  if (filters.pageSize) params.pageSize = filters.pageSize;
  if (filters.sortBy) params.sortBy = filters.sortBy;
  if (filters.sortDir) params.sortDir = filters.sortDir;
  if (filters.userId) params.userId = filters.userId;
  if (filters.search?.trim()) params.search = filters.search.trim();

  if (typeof filters.success === "boolean") {
    params.success = filters.success;
  }

  return params;
}

export async function loginAdmin(data: {
  login: string;
  password: string;
}): Promise<LoginResponse> {
  const response = await http.post<LoginResponse>("/api/admin/login", data);
  return response.data;
}

export async function getAdminMe(): Promise<{ user: AdminUser }> {
  const response = await http.get<{ user: AdminUser }>("/api/admin/me");
  return response.data;
}

export async function getAdminLoginLogs(
  filters: AdminLoginLogFilters = {},
): Promise<AdminLoginLogsResponse> {
  const response = await http.get<AdminLoginLogsResponse>(
    "/api/admin/login-logs",
    {
      params: buildLoginLogParams(filters),
    },
  );

  return response.data;
}
