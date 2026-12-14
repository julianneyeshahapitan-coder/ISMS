import { request } from "./api";

export function requestResetCode(email: string): Promise<void> {
  return request<{ ok: boolean }>("POST", "/api/auth/forgot-password", { email }).then(
    () => undefined
  );
}

export function resetPassword(
  email: string,
  code: string,
  newPassword: string
): Promise<void> {
  return request<{ ok: boolean }>("POST", "/api/auth/reset-password", {
    email,
    code,
    newPassword,
  }).then(() => undefined);
}
