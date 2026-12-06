import type {
  AccountUpdatePayload,
  AuthResponse,
  AuthUser,
  ChangePasswordPayload,
  DeleteAccountPayload,
  DeleteAccountResponse,
  LoginPayload,
  RegisterPayload,
  RegisterResponse,
} from "../types/auth";
import { apiRequest } from "./api";

const AUTH_PREFIX = "/api/v1/auth";

export function login(payload: LoginPayload): Promise<AuthResponse> {
  return apiRequest<AuthResponse>(`${AUTH_PREFIX}/login`, {
    method: "POST",
    body: payload,
  });
}

export function register(payload: RegisterPayload): Promise<RegisterResponse> {
  return apiRequest<RegisterResponse>(`${AUTH_PREFIX}/register`, {
    method: "POST",
    body: payload,
  });
}

export function getCurrentUser(token?: string): Promise<AuthUser> {
  return apiRequest<AuthUser>(`${AUTH_PREFIX}/me`, {
    method: "GET",
    auth: true,
    token,
  });
}

export function updateAccount(payload: AccountUpdatePayload): Promise<AuthUser> {
  return apiRequest<AuthUser>(`${AUTH_PREFIX}/me`, {
    method: "PATCH",
    body: payload,
    auth: true,
  });
}

export function changePassword(payload: ChangePasswordPayload): Promise<null> {
  return apiRequest<null>(`${AUTH_PREFIX}/change-password`, {
    method: "POST",
    body: payload,
    auth: true,
  });
}

export function deleteAccount(payload: DeleteAccountPayload): Promise<DeleteAccountResponse> {
  return apiRequest<DeleteAccountResponse>(`${AUTH_PREFIX}/me`, {
    method: "DELETE",
    body: payload,
    auth: true,
  });
}
