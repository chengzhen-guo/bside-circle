import { expect, test } from "@playwright/test";
import { createPost, register, uniq } from "./helpers";

test("register → post → visible in feed, /search and Circle AI as a native card", async ({ page }) => {
  await register(page);
  const token = uniq("zq");
  const title = `E2E 周末读书会 ${token}`;
  const path = await createPost(page, { title, body: `一起读书喝咖啡，欢迎参加。关键词 ${token}` });

  // Feed
  await page.goto("/");
  const feedCard = page.getByRole("main").getByRole("article").filter({ hasText: title });
  await expect(feedCard).toBeVisible();
  await expect(feedCard).not.toContainText("示例内容");

  // Classic search
  await page.goto(`/search?q=${encodeURIComponent(token)}`);
  await expect(page.getByRole("main").getByRole("article").filter({ hasText: title })).toBeVisible();

  // Circle AI shares the same native index
  await page.goto(`/ai?q=${encodeURIComponent(token)}`);
  const nativeCard = page.getByRole("link").filter({ hasText: title });
  await expect(nativeCard).toBeVisible();
  await expect(nativeCard).toContainText("Circle 原生");
  await expect(nativeCard).toHaveAttribute("href", path);
});
