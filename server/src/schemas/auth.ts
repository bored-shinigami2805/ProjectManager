import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, isCommonPassword } from "../lib/password";
import { email } from "./common";

export const password = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH)
  .refine((value) => !isCommonPassword(value), {
    message: "That password appears in lists of commonly used passwords",
  });

export const registerBody = z
  .object({
    email,
    name: z.string().trim().min(1).max(80),
    password,
  })
  .strict();

export const loginBody = z
  .object({
    email,
    // No policy check on login: rejecting a short password here would tell an
    // attacker their guess was not even eligible, and it breaks existing users
    // when the policy tightens.
    password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
  })
  .strict();

export const changePasswordBody = z
  .object({
    currentPassword: z.string().min(1).max(MAX_PASSWORD_LENGTH),
    newPassword: password,
  })
  .strict();

export const deleteAccountBody = z
  .object({
    password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
  })
  .strict();
