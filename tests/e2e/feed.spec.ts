import { expect, test } from "@playwright/test";

test.describe("anonymous feed", () => {
  test("shows synthetic demo posts with the 示例内容 badge", async ({ page }) => {
    await page.goto("/");
    const cards = page.getByRole("main").getByRole("article");
    await expect(cards.first()).toBeVisible();
    await expect(cards.filter({ hasText: "示例内容" }).first()).toBeVisible();
    // Anonymous visitors get login/register, not the post button.
    await expect(page.getByRole("banner").getByRole("link", { name: "登录" })).toBeVisible();
    await expect(page.getByRole("link", { name: "发帖" })).toHaveCount(0);
  });

  test("channel filter only shows posts from that channel", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("main").getByRole("navigation").getByRole("link", { name: "寻找搭子" }).click();
    await expect(page).toHaveURL(/\/c\/companions$/);
    await expect(page.getByRole("heading", { level: 1, name: "寻找搭子" })).toBeVisible();
    const cards = page.getByRole("main").getByRole("article");
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    for (let i = 0; i < count; i++) {
      await expect(cards.nth(i).getByRole("link", { name: "寻找搭子" })).toBeVisible();
    }
  });

  test("switching the locale to English changes the nav labels", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("banner").getByRole("navigation");
    await expect(nav.getByRole("link", { name: "社区" })).toBeVisible();
    await page.getByRole("button", { name: "English" }).click();
    await expect(nav.getByRole("link", { name: "Community" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Search" })).toBeVisible();
    await expect(page.getByRole("banner").getByRole("link", { name: "Log in" })).toBeVisible();
    // Switch back so the cookie state does not leak into other specs' expectations.
    await page.getByRole("button", { name: "中文" }).click();
    await expect(nav.getByRole("link", { name: "社区" })).toBeVisible();
  });
});
