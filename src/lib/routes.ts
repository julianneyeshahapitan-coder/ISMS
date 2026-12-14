import type { User } from "./api";

export function homePathFor(user: User): string {
  return user.role === "admin" ? "/admin" : "/home";
}