import { expect, type Page } from "@playwright/test";

export const ADMIN_EMAIL = "admin@example.invalid";
export const ADMIN_PASSWORD = "e2e-admin-password-123";
export const USER_PASSWORD = "e2e-user-password-123";

/** Short unique token (lowercase alphanumerics) for titles/handles. */
export function uniq(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Registers a fresh user through the UI; ends logged in. */
export async function register(page: Page, handle = uniq("e2e_")) {
  await page.goto("/account/register");
  await page.getByLabel("邮箱").fill(`${handle}@example.invalid`);
  await page.getByLabel("密码（至少 10 位）").fill(USER_PASSWORD);
  await page.getByLabel("用户名（字母数字下划线）").fill(handle);
  await page.getByLabel("昵称").fill(handle);
  await page.getByRole("checkbox").check();
  await page.getByRole("main").getByRole("button", { name: "注册" }).click();
  await expect(page.getByRole("button", { name: "退出" })).toBeVisible();
  return handle;
}

export async function login(page: Page, email: string, password: string) {
  await page.goto("/account/login");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码（至少 10 位）").fill(password);
  await page.getByRole("main").getByRole("button", { name: "登录" }).click();
  await expect(page.getByRole("button", { name: "退出" })).toBeVisible();
}

export async function logout(page: Page) {
  await page.getByRole("button", { name: "退出" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "登录" })).toBeVisible();
}

/** Types a question into Circle AI and sends it, retrying until the client component has hydrated. */
export async function askAi(page: Page, text: string) {
  const input = page.getByRole("textbox", { name: /例如/ });
  const send = page.getByRole("button", { name: "发送" });
  await expect(async () => {
    await input.fill(text);
    await expect(send).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 60_000 });
  await send.click();
}

/** Creates a post via /new; returns its /p/<id> path. */
export async function createPost(page: Page, opts: { title: string; body: string }) {
  await page.goto("/new");
  await page.getByLabel("标题").fill(opts.title);
  await page.getByLabel("正文").fill(opts.body);
  await page.getByRole("main").getByRole("button", { name: "发布" }).click();
  await expect(page).toHaveURL(/\/p\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1, name: opts.title })).toBeVisible();
  return new URL(page.url()).pathname;
}
