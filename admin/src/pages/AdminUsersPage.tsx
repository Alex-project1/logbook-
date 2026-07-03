import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { SyntheticEvent } from "react";
import {
  createAdminUser,
  deleteAdminUser,
  getAdminUsers,
  updateAdminUser,
} from "../api/admin-users.api";
import type {
  AdminUserFilters,
  AdminUserRoleCode,
  AdminUserRow,
  AdminUsersResponse,
} from "../api/admin-users.api";
import { getAdminLoginLogs } from "../api/auth.api";
import type { AdminLoginLogFilters, AdminLoginLogsResponse } from "../api/auth.api";
import { getCities } from "../api/cities.api";
import type { City } from "../api/cities.api";

type AdminUserForm = {
  name: string;
  login: string;
  email: string;
  password: string;
  roleCode: AdminUserRoleCode;
  isActive: boolean;
};

const defaultFilters: AdminUserFilters = {
  page: 1,
  pageSize: 20,
  includeArchived: false,
};

const defaultLoginLogFilters: AdminLoginLogFilters = {
  page: 1,
  pageSize: 20,
  sortBy: "createdAt",
  sortDir: "desc",
};

type SortDirection = "asc" | "desc";
type AdminLoginLogSortKey = NonNullable<AdminLoginLogFilters["sortBy"]>;

type AdminLoginLogTableSort = {
  key: AdminLoginLogSortKey;
  direction: SortDirection;
};

const defaultLoginLogSort: AdminLoginLogTableSort = {
  key: "createdAt",
  direction: "desc",
};

function getNextLoginLogSort(
  currentSort: AdminLoginLogTableSort,
  key: AdminLoginLogSortKey,
): AdminLoginLogTableSort {
  if (currentSort.key !== key) {
    return {
      key,
      direction: key === "createdAt" ? "desc" : "asc",
    };
  }

  return {
    key,
    direction: currentSort.direction === "desc" ? "asc" : "desc",
  };
}

function getSortableHeaderStyle(active: boolean): CSSProperties {
  return {
    cursor: "pointer",
    userSelect: "none",
    whiteSpace: "nowrap",
    background: active ? "rgba(14, 116, 144, 0.12)" : undefined,
    boxShadow: active ? "inset 0 -2px 0 rgba(14, 116, 144, 0.45)" : undefined,
  };
}

const initialForm: AdminUserForm = {
  name: "",
  login: "",
  email: "",
  password: "",
  roleCode: "admin",
  isActive: true,
};

const roleLabels: Record<string, string> = {
  admin: "Администратор",
  viewer: "Наблюдатель",
  super_admin: "Супер администратор",
};

const KYIV_TIME_ZONE = "Europe/Kyiv";

function formatDateTime(value: string | null) {
  if (!value) return "—";

  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: KYIV_TIME_ZONE,
  });
}

function getRoleLabel(roleCode: string | null | undefined) {
  return roleLabels[roleCode ?? ""] ?? roleCode ?? "—";
}

function formatIpAddress(value: string | null | undefined) {
  if (!value) return "—";

  if (value === "::1" || value === "127.0.0.1") {
    return "Локально";
  }

  if (value.startsWith("::ffff:")) {
    return value.replace("::ffff:", "");
  }

  return value;
}

function getIpHint(value: string | null | undefined) {
  if (!value) return "IP не определён";

  if (value === "::1" || value === "127.0.0.1") {
    return "Вход с этого же компьютера или локального сервера";
  }

  return "IP-адрес подключения";
}


type LoginLocationInfo = {
  country?: string | null;
  region?: string | null;
  city?: string | null;
  timezone?: string | null;
  isp?: string | null;
  ipAddress?: string | null;
};

function isLocalIp(value: string | null | undefined) {
  return value === "::1" || value === "127.0.0.1" || value === "localhost";
}

function formatLoginLocation(location: LoginLocationInfo) {
  if (isLocalIp(location.ipAddress)) {
    return "Локально";
  }

  const parts = [location.city, location.region, location.country]
    .map((part) => part?.trim())
    .filter(Boolean);

  return parts.length ? parts.join(", ") : "Локация не определена";
}

function formatLoginLocationDetails(location: LoginLocationInfo) {
  if (isLocalIp(location.ipAddress)) {
    return "Вход с этого же компьютера или локального сервера";
  }

  const parts = [
    location.ipAddress ? `IP: ${formatIpAddress(location.ipAddress)}` : null,
    location.isp ? `Провайдер: ${location.isp}` : null,
    location.timezone ? `Часовой пояс: ${location.timezone}` : null,
  ].filter(Boolean);

  return parts.length ? parts.join(" · ") : "Локация по IP не определена";
}

function getFailureReasonLabel(value: string | null | undefined) {
  const labels: Record<string, string> = {
    VALIDATION_ERROR: "Некорректно заполнена форма",
    USER_NOT_FOUND: "Пользователь не найден",
    USER_INACTIVE: "Пользователь выключен или удалён",
    INVALID_PASSWORD: "Неверный пароль",
  };

  return value ? labels[value] ?? value : "—";
}

function getBrowserInfo(userAgent: string | null | undefined) {
  if (!userAgent) return "Браузер не определён";

  const browserMatchers: Array<[RegExp, string]> = [
    [/Edg\/(\d+)/, "Microsoft Edge"],
    [/OPR\/(\d+)/, "Opera"],
    [/YaBrowser\/(\d+)/, "Яндекс Браузер"],
    [/Chrome\/(\d+)/, "Chrome"],
    [/Firefox\/(\d+)/, "Firefox"],
    [/Version\/(\d+).*Safari/, "Safari"],
  ];

  for (const [regex, name] of browserMatchers) {
    const match = userAgent.match(regex);

    if (match?.[1]) {
      return `${name} ${match[1]}`;
    }
  }

  return "Браузер не определён";
}

function getOsInfo(userAgent: string | null | undefined) {
  if (!userAgent) return "ОС не определена";

  if (/Windows NT 10\.0/.test(userAgent)) return "Windows 10/11";
  if (/Windows NT 6\.3/.test(userAgent)) return "Windows 8.1";
  if (/Windows NT 6\.2/.test(userAgent)) return "Windows 8";
  if (/Windows NT 6\.1/.test(userAgent)) return "Windows 7";
  if (/Android/.test(userAgent)) return "Android";
  if (/iPhone|iPad|iPod/.test(userAgent)) return "iOS";
  if (/Mac OS X/.test(userAgent)) return "macOS";
  if (/Linux/.test(userAgent)) return "Linux";

  return "ОС не определена";
}

function getDeviceInfo(userAgent: string | null | undefined) {
  if (!userAgent) return "Устройство не определено";

  if (/iPad|Tablet/.test(userAgent)) return "Планшет";
  if (/Mobile|iPhone|Android/.test(userAgent)) return "Телефон";

  return "Компьютер";
}

function formatUserAgentShort(userAgent: string | null | undefined) {
  if (!userAgent) return "—";

  return `${getBrowserInfo(userAgent)} · ${getOsInfo(userAgent)}`;
}

function formatUserAgentDetails(userAgent: string | null | undefined) {
  if (!userAgent) return "User-Agent не передан";

  return getDeviceInfo(userAgent);
}

export function AdminUsersPage() {
  const [filters, setFilters] = useState<AdminUserFilters>(defaultFilters);
  const [report, setReport] = useState<AdminUsersResponse | null>(null);
  const [loginLogsReport, setLoginLogsReport] =
    useState<AdminLoginLogsResponse | null>(null);
  const [loginLogFilters, setLoginLogFilters] =
    useState<AdminLoginLogFilters>(defaultLoginLogFilters);
  const [loginLogSort, setLoginLogSort] =
    useState<AdminLoginLogTableSort>(defaultLoginLogSort);

  const [cities, setCities] = useState<City[]>([]);
  const [form, setForm] = useState<AdminUserForm>(initialForm);
  const [selectedCityIds, setSelectedCityIds] = useState<number[]>([]);

  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [loginLogsLoading, setLoginLogsLoading] = useState(true);
  const [referencesLoading, setReferencesLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const rows = report?.data ?? [];
  const loginLogs = loginLogsReport?.data ?? [];
  const pagination = report?.pagination;
  const loginLogsPagination = loginLogsReport?.pagination;

  const activeCities = useMemo(
    () => cities.filter((city) => city.isActive),
    [cities]
  );

  const loginLogPageStats = useMemo(() => {
    const successCount = loginLogs.filter((log) => log.success).length;
    const failedCount = loginLogs.length - successCount;
    const uniqueIpCount = new Set(
      loginLogs.map((log) => formatIpAddress(log.ipAddress)).filter(Boolean),
    ).size;

    return {
      successCount,
      failedCount,
      uniqueIpCount,
    };
  }, [loginLogs]);

  async function loadReferences() {
    setReferencesLoading(true);

    try {
      const citiesData = await getCities(false);
      setCities(citiesData);
    } catch {
      setError("Не вдалося завантажити міста");
    } finally {
      setReferencesLoading(false);
    }
  }

  async function loadUsers(nextFilters = filters) {
    setLoading(true);
    setError("");

    try {
      const data = await getAdminUsers(nextFilters);
      setReport(data);
    } catch {
      setError("Не вдалося завантажити користувачів");
    } finally {
      setLoading(false);
    }
  }

  async function loadLoginLogs(
    nextFilters: AdminLoginLogFilters = loginLogFilters,
  ) {
    setLoginLogsLoading(true);

    try {
      const data = await getAdminLoginLogs(nextFilters);
      setLoginLogsReport(data);
    } catch {
      setLoginLogsReport(null);
    } finally {
      setLoginLogsLoading(false);
    }
  }

  useEffect(() => {
    loadReferences();
    loadUsers(defaultFilters);
    loadLoginLogs(defaultLoginLogFilters);
  }, []);

  function updateFilter<Key extends keyof AdminUserFilters>(
    key: Key,
    value: AdminUserFilters[Key]
  ) {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      page: key === "page" ? (value as number) : 1,
    }));
  }

  function updateForm<Key extends keyof AdminUserForm>(
    key: Key,
    value: AdminUserForm[Key]
  ) {
    setForm((prev) => ({
      ...prev,
      [key]: value,
    }));
  }

  function toggleCity(cityId: number) {
    setSelectedCityIds((prev) =>
      prev.includes(cityId)
        ? prev.filter((id) => id !== cityId)
        : [...prev, cityId]
    );
  }

  function resetForm() {
    setForm(initialForm);
    setSelectedCityIds([]);
    setEditingUserId(null);
    setError("");
    setSuccess("");
  }

  function startEdit(user: AdminUserRow) {
    if (user.role.code === "super_admin") {
      setError("Супер адміністратора не можна редагувати через цей розділ");
      return;
    }

    if (user.deletedAt) {
      setError("Видаленого користувача не можна редагувати");
      return;
    }

    setEditingUserId(user.id);
    setForm({
      name: user.name,
      login: user.login,
      email: user.email ?? "",
      password: "",
      roleCode: user.role.code === "viewer" ? "viewer" : "admin",
      isActive: user.isActive,
    });
    setSelectedCityIds(user.cityAccesses.map((access) => access.cityId));
    setError("");
    setSuccess("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  function validateForm() {
    if (!form.name.trim()) return "Вкажіть ім’я користувача";
    if (!form.login.trim()) return "Вкажіть логін";

    if (!editingUserId && form.password.length < 6) {
      return "Пароль має містити щонайменше 6 символів";
    }

    if (editingUserId && form.password && form.password.length < 6) {
      return "Новий пароль має містити щонайменше 6 символів";
    }

    if (selectedCityIds.length === 0) {
      return "Оберіть хоча б одне місто доступу";
    }

    return "";
  }

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      setSuccess("");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      if (editingUserId) {
        await updateAdminUser(editingUserId, {
          name: form.name.trim(),
          login: form.login.trim(),
          email: form.email.trim() || null,
          password: form.password.trim() || undefined,
          roleCode: form.roleCode,
          cityIds: selectedCityIds,
          isActive: form.isActive,
        });

        setSuccess("Користувача оновлено");
      } else {
        await createAdminUser({
          name: form.name.trim(),
          login: form.login.trim(),
          email: form.email.trim() || null,
          password: form.password,
          roleCode: form.roleCode,
          cityIds: selectedCityIds,
        });

        setSuccess("Користувача створено");
      }

      resetForm();
      await loadUsers(filters);
    } catch (err: any) {
      setError(err.response?.data?.message || "Не вдалося зберегти користувача");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(user: AdminUserRow) {
    const confirmed = window.confirm(
      `Видалити користувача ${user.name} (${user.login})?`
    );

    if (!confirmed) {
      return;
    }

    setDeletingUserId(user.id);
    setError("");
    setSuccess("");

    try {
      await deleteAdminUser(user.id);
      setSuccess("Користувача видалено");
      await loadUsers(filters);
    } catch (err: any) {
      setError(err.response?.data?.message || "Не вдалося видалити користувача");
    } finally {
      setDeletingUserId(null);
    }
  }

  async function handleApply() {
    const nextFilters: AdminUserFilters = {
      ...filters,
      page: 1,
    };

    setFilters(nextFilters);
    await loadUsers(nextFilters);
  }

  async function handleResetFilters() {
    setFilters(defaultFilters);
    await loadUsers(defaultFilters);
  }

  async function handlePageChange(page: number) {
    const nextFilters: AdminUserFilters = {
      ...filters,
      page,
    };

    setFilters(nextFilters);
    await loadUsers(nextFilters);
  }

  async function handlePageSizeChange(pageSize: number) {
    const nextFilters: AdminUserFilters = {
      ...filters,
      page: 1,
      pageSize,
    };

    setFilters(nextFilters);
    await loadUsers(nextFilters);
  }


  async function handleLoginLogsRefresh() {
    const nextFilters: AdminLoginLogFilters = {
      ...loginLogFilters,
      sortBy: loginLogSort.key,
      sortDir: loginLogSort.direction,
      page: 1,
    };

    setLoginLogFilters(nextFilters);
    await loadLoginLogs(nextFilters);
  }

  async function handleLoginLogsPageChange(page: number) {
    const nextFilters: AdminLoginLogFilters = {
      ...loginLogFilters,
      sortBy: loginLogSort.key,
      sortDir: loginLogSort.direction,
      page,
    };

    setLoginLogFilters(nextFilters);
    await loadLoginLogs(nextFilters);
  }

  async function handleLoginLogsPageSizeChange(pageSize: number) {
    const nextFilters: AdminLoginLogFilters = {
      ...loginLogFilters,
      sortBy: loginLogSort.key,
      sortDir: loginLogSort.direction,
      page: 1,
      pageSize,
    };

    setLoginLogFilters(nextFilters);
    await loadLoginLogs(nextFilters);
  }

  async function handleLoginLogsSort(key: AdminLoginLogSortKey) {
    const nextSort = getNextLoginLogSort(loginLogSort, key);

    setLoginLogSort(nextSort);

    const nextFilters: AdminLoginLogFilters = {
      ...loginLogFilters,
      sortBy: nextSort.key,
      sortDir: nextSort.direction,
      page: 1,
    };

    setLoginLogFilters(nextFilters);
    await loadLoginLogs(nextFilters);
  }

  function renderLoginLogSortableHeader(
    label: string,
    key: AdminLoginLogSortKey,
  ) {
    const active = loginLogSort.key === key;

    return (
      <th
        onClick={() => handleLoginLogsSort(key)}
        style={getSortableHeaderStyle(active)}
        title="Нажмите для сортировки"
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          {label}
          <span style={{ fontSize: 11, opacity: active ? 1 : 0.45 }}>
            {active ? (loginLogSort.direction === "asc" ? "↑" : "↓") : "↕"}
          </span>
        </span>
      </th>
    );
  }

  return (
    <div className="page">
      <style>{`
        .admin-login-logs-table thead th[title="Нажмите для сортировки"]:hover {
          background: rgba(14, 116, 144, 0.16);
        }
      `}</style>
      <div className="page-header">
        <div>
          <h1>Адміністратори</h1>
          <p>
            Керування адміністраторами та спостерігачами, призначення міст
            доступу
          </p>
        </div>
      </div>

      <div className="content-grid admin-users-grid">
        <form className="panel-card" onSubmit={handleSubmit}>
          <div className="form-title-row">
            <h2>
              {editingUserId ? "Редагувати користувача" : "Новий користувач"}
            </h2>

            {editingUserId && (
              <button
                type="button"
                className="small-button"
                onClick={resetForm}
              >
                Скасувати
              </button>
            )}
          </div>

          <label className="field">
            <span>Ім’я</span>
            <input
              value={form.name}
              onChange={(event) => updateForm("name", event.target.value)}
              placeholder="Наприклад: Адміністратор Запоріжжя"
            />
          </label>

          <label className="field">
            <span>Логін</span>
            <input
              value={form.login}
              onChange={(event) => updateForm("login", event.target.value)}
              placeholder="cityadmin_zp"
            />
          </label>

          <label className="field">
            <span>Email</span>
            <input
              value={form.email}
              onChange={(event) => updateForm("email", event.target.value)}
              placeholder="Необов’язково"
            />
          </label>

          <label className="field">
            <span>
              Пароль {editingUserId ? "(залиште порожнім, якщо не змінювати)" : ""}
            </span>
            <input
              type="password"
              value={form.password}
              onChange={(event) => updateForm("password", event.target.value)}
              placeholder={editingUserId ? "Новий пароль" : "Мінімум 6 символів"}
            />
          </label>

          <label className="field">
            <span>Роль</span>
            <select
              value={form.roleCode}
              onChange={(event) =>
                updateForm("roleCode", event.target.value as AdminUserRoleCode)
              }
            >
              <option value="admin">Адміністратор</option>
              <option value="viewer">Спостерігач</option>
            </select>
          </label>

          {editingUserId && (
            <label className="checkbox-field admin-active-checkbox">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) =>
                  updateForm("isActive", event.target.checked)
                }
              />
              <span>Користувач активний</span>
            </label>
          )}

          <div className="field">
            <span>Міста доступу</span>

            {referencesLoading ? (
              <div className="empty-state">Завантаження міст...</div>
            ) : activeCities.length === 0 ? (
              <div className="empty-state">Немає активних міст</div>
            ) : (
              <div className="city-checkbox-list">
                {activeCities.map((city) => (
                  <label className="city-checkbox" key={city.id}>
                    <input
                      type="checkbox"
                      checked={selectedCityIds.includes(city.id)}
                      onChange={() => toggleCity(city.id)}
                    />
                    <span>{city.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {form.roleCode === "admin" ? (
            <div className="role-help-card">
              <strong>Адміністратор</strong>
              <span>
                Може керувати співробітниками, машинами, нарядами та змінами в
                обраних містах.
              </span>
            </div>
          ) : (
            <div className="role-help-card">
              <strong>Спостерігач</strong>
              <span>
                Може лише переглядати звіти та довідники за обраними
                містами.
              </span>
            </div>
          )}

          {error && <div className="form-error">{error}</div>}
          {success && <div className="form-success">{success}</div>}

          <button className="primary-button" disabled={saving}>
            {saving
              ? "Зберігаємо..."
              : editingUserId
                ? "Зберегти зміни"
                : "Створити користувача"}
          </button>
        </form>

        <div className="panel-card table-card">
          <div className="table-header">
            <div>
              <h2>Список користувачів</h2>
              <p>
                Усього рядків: {(pagination?.total ?? 0).toLocaleString("uk-UA")} ·
                Сторінка {pagination?.page ?? 1} з{" "}
                {pagination?.totalPages ?? 1}
              </p>
            </div>

            <div className="table-header-actions">
              <select
                className="compact-select"
                value={filters.pageSize ?? 20}
                onChange={(event) =>
                  handlePageSizeChange(Number(event.target.value))
                }
              >
                <option value={20}>20 рядків</option>
                <option value={50}>50 рядків</option>
                <option value={100}>100 рядків</option>
              </select>
            </div>
          </div>

          <div className="admin-users-filters">
            <label className="field">
              <span>Роль</span>
              <select
                value={filters.roleCode ?? ""}
                onChange={(event) =>
                  updateFilter("roleCode", event.target.value || undefined)
                }
              >
                <option value="">Усі ролі</option>
                <option value="admin">Адміністратор</option>
                <option value="viewer">Спостерігач</option>
              </select>
            </label>

            <label className="field">
              <span>Місто</span>
              <select
                value={filters.cityId ?? 0}
                onChange={(event) =>
                  updateFilter("cityId", Number(event.target.value) || undefined)
                }
              >
                <option value={0}>Усі міста</option>

                {activeCities.map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Пошук</span>
              <input
                value={filters.search ?? ""}
                onChange={(event) => updateFilter("search", event.target.value)}
                placeholder="Ім’я, логін, email..."
              />
            </label>

            <label className="checkbox-field admin-users-archive-filter">
              <input
                type="checkbox"
                checked={Boolean(filters.includeArchived)}
                onChange={(event) =>
                  updateFilter("includeArchived", event.target.checked)
                }
              />
              <span>Показувати видалених</span>
            </label>
          </div>

          <div className="report-filter-actions">
            <button
              className="primary-button"
              onClick={handleApply}
              disabled={loading}
            >
              {loading ? "Завантаження..." : "Сформувати"}
            </button>

            <button className="secondary-button" onClick={handleResetFilters}>
              Скинути
            </button>
          </div>

          {loading ? (
            <div className="empty-state">Завантаження користувачів...</div>
          ) : rows.length === 0 ? (
            <div className="empty-state">Користувачів не знайдено</div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table admin-users-table">
                  <thead>
                    <tr>
                      <th>Користувач</th>
                      <th>Роль</th>
                      <th>Міста</th>
                      <th>Статус</th>
                      <th>Створено</th>
                      <th>Останній вхід</th>
                      <th>Дії</th>
                    </tr>
                  </thead>

                  <tbody>
                    {rows.map((user) => {
                      const isSuperAdmin = user.role.code === "super_admin";
                      const isDeleted = Boolean(user.deletedAt);

                      return (
                        <tr key={user.id}>
                          <td>
                            <strong>{user.name}</strong>
                            <div className="muted-text">{user.login}</div>
                            {user.email && (
                              <div className="muted-text">{user.email}</div>
                            )}
                          </td>

                          <td>
                            <span className={`role-badge role-${user.role.code}`}>
                              {getRoleLabel(user.role.code)}
                            </span>
                          </td>

                          <td>
                            {isSuperAdmin ? (
                              <span className="muted-text">Усі міста</span>
                            ) : user.cityAccesses.length === 0 ? (
                              <span className="muted-text">Немає доступу</span>
                            ) : (
                              <div className="city-pill-list">
                                {user.cityAccesses.map((access) => (
                                  <span className="city-pill" key={access.id}>
                                    {access.city.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          <td>
                            {isDeleted ? (
                              <span className="status-badge status-inactive">
                                Видалений
                              </span>
                            ) : user.isActive ? (
                              <span className="status-badge status-active">
                                Активний
                              </span>
                            ) : (
                              <span className="status-badge status-inactive">
                                Вимкнений
                              </span>
                            )}
                          </td>

                          <td>{formatDateTime(user.createdAt)}</td>

                          <td>
                            <strong>{formatDateTime(user.lastLoginAt)}</strong>
                            {user.lastLoginAt ? (
                              <>
                                <div
                                  className="muted-text"
                                  title={formatLoginLocationDetails({
                                    country: user.lastLoginCountry,
                                    region: user.lastLoginRegion,
                                    city: user.lastLoginCity,
                                    timezone: user.lastLoginTimezone,
                                    isp: user.lastLoginIsp,
                                    ipAddress: user.lastLoginIp,
                                  })}
                                >
                                  {formatLoginLocation({
                                    country: user.lastLoginCountry,
                                    region: user.lastLoginRegion,
                                    city: user.lastLoginCity,
                                    timezone: user.lastLoginTimezone,
                                    isp: user.lastLoginIsp,
                                    ipAddress: user.lastLoginIp,
                                  })}
                                </div>
                                <div
                                  className="muted-text"
                                  title={user.lastLoginUserAgent ?? undefined}
                                >
                                  {formatUserAgentShort(user.lastLoginUserAgent)}
                                </div>
                              </>
                            ) : (
                              <div className="muted-text">Ещё не входил</div>
                            )}
                          </td>

                          <td>
                            {isSuperAdmin ? (
                              <span className="muted-text">Недоступно</span>
                            ) : isDeleted ? (
                              <span className="muted-text">Видалений</span>
                            ) : (
                              <div className="table-actions">
                                <button
                                  className="small-button"
                                  onClick={() => startEdit(user)}
                                >
                                  Редагувати
                                </button>

                                <button
                                  className="small-button danger-button"
                                  onClick={() => handleDelete(user)}
                                  disabled={deletingUserId === user.id}
                                >
                                  {deletingUserId === user.id
                                    ? "Видаляємо..."
                                    : "Видалити"}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="pagination-bar">
                <button
                  className="secondary-button"
                  disabled={(pagination?.page ?? 1) <= 1}
                  onClick={() => handlePageChange((pagination?.page ?? 1) - 1)}
                >
                  Назад
                </button>

                <span>
                  Сторінка {pagination?.page ?? 1} з{" "}
                  {pagination?.totalPages ?? 1}
                </span>

                <button
                  className="secondary-button"
                  disabled={
                    (pagination?.page ?? 1) >= (pagination?.totalPages ?? 1)
                  }
                  onClick={() => handlePageChange((pagination?.page ?? 1) + 1)}
                >
                  Вперед
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="panel-card table-card">
        <div className="table-header">
          <div>
            <h2>Журнал входов</h2>
            <p>
              Последние попытки входа в админку · Всего: {" "}
              {(loginLogsPagination?.total ?? 0).toLocaleString("uk-UA")}
            </p>
          </div>

          <div className="table-header-actions">
            <select
              className="compact-select"
              value={loginLogFilters.pageSize ?? 20}
              onChange={(event) =>
                handleLoginLogsPageSizeChange(Number(event.target.value))
              }
            >
              <option value={10}>10 рядків</option>
              <option value={20}>20 рядків</option>
              <option value={50}>50 рядків</option>
              <option value={100}>100 рядків</option>
            </select>

            <button
              className="secondary-button"
              onClick={handleLoginLogsRefresh}
              disabled={loginLogsLoading}
            >
              {loginLogsLoading ? "Обновляем..." : "Обновить"}
            </button>
          </div>
        </div>

        {loginLogsLoading ? (
          <div className="empty-state">Загрузка журнала входов...</div>
        ) : loginLogs.length === 0 ? (
          <div className="empty-state">Журнал входов пустой</div>
        ) : (
          <>
            <div className="stats-grid report-stats-grid">
              <div className="stat-card">
                <span>Успешных входов на странице</span>
                <strong>{loginLogPageStats.successCount}</strong>
              </div>

              <div className="stat-card">
                <span>Ошибок входа на странице</span>
                <strong>{loginLogPageStats.failedCount}</strong>
              </div>

              <div className="stat-card">
                <span>IP-адресов на странице</span>
                <strong>{loginLogPageStats.uniqueIpCount}</strong>
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table admin-login-logs-table">
                <thead>
                  <tr>
                    {renderLoginLogSortableHeader("Время", "createdAt")}
                    {renderLoginLogSortableHeader("Пользователь", "userName")}
                    {renderLoginLogSortableHeader("Логин", "login")}
                    {renderLoginLogSortableHeader("Результат", "success")}
                    {renderLoginLogSortableHeader("Откуда", "locationCity")}
                    {renderLoginLogSortableHeader("Устройство", "userAgent")}
                  </tr>
                </thead>

                <tbody>
                  {loginLogs.map((log) => (
                    <tr key={log.id}>
                      <td>
                        <strong>{formatDateTime(log.createdAt)}</strong>
                        <div className="muted-text">по Киеву</div>
                      </td>
                      <td>
                        <strong>{log.user?.name ?? log.userName ?? "—"}</strong>
                        {log.roleCode && (
                          <div className="muted-text">
                            {getRoleLabel(log.roleCode)}
                          </div>
                        )}
                      </td>
                      <td>
                        <strong>{log.login}</strong>
                      </td>
                      <td>
                        {log.success ? (
                          <span className="status-badge status-active">
                            Успешный вход
                          </span>
                        ) : (
                          <span className="status-badge status-inactive">
                            Ошибка входа
                          </span>
                        )}
                        {!log.success && log.failureReason && (
                          <div className="muted-text">
                            Причина: {getFailureReasonLabel(log.failureReason)}
                          </div>
                        )}
                      </td>
                      <td>
                        <strong>
                          {formatLoginLocation({
                            country: log.locationCountry,
                            region: log.locationRegion,
                            city: log.locationCity,
                            timezone: log.locationTimezone,
                            isp: log.locationIsp,
                            ipAddress: log.ipAddress,
                          })}
                        </strong>
                        <div
                          className="muted-text"
                          title={formatLoginLocationDetails({
                            country: log.locationCountry,
                            region: log.locationRegion,
                            city: log.locationCity,
                            timezone: log.locationTimezone,
                            isp: log.locationIsp,
                            ipAddress: log.ipAddress,
                          })}
                        >
                          {formatLoginLocationDetails({
                            country: log.locationCountry,
                            region: log.locationRegion,
                            city: log.locationCity,
                            timezone: log.locationTimezone,
                            isp: log.locationIsp,
                            ipAddress: log.ipAddress,
                          })}
                        </div>
                      </td>
                      <td title={log.userAgent ?? undefined}>
                        <strong>{formatUserAgentShort(log.userAgent)}</strong>
                        <div className="muted-text">
                          {formatUserAgentDetails(log.userAgent)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar">
              <button
                className="secondary-button"
                disabled={(loginLogsPagination?.page ?? 1) <= 1}
                onClick={() =>
                  handleLoginLogsPageChange((loginLogsPagination?.page ?? 1) - 1)
                }
              >
                Назад
              </button>

              <span>
                Страница {loginLogsPagination?.page ?? 1} из {" "}
                {loginLogsPagination?.totalPages ?? 1}
              </span>

              <button
                className="secondary-button"
                disabled={
                  (loginLogsPagination?.page ?? 1) >=
                  (loginLogsPagination?.totalPages ?? 1)
                }
                onClick={() =>
                  handleLoginLogsPageChange((loginLogsPagination?.page ?? 1) + 1)
                }
              >
                Вперед
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}