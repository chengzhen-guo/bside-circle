import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, createPost, login, logout, register, uniq } from "./helpers";

test("report → admin removes the post → anonymous users get 404", async ({ page, browser }) => {
  // Author creates a post.
  await register(page);
  const title = `E2E 待举报帖子 ${uniq("rp")}`;
  const path = await createPost(page, { title, body: "这是一条用于测试举报与审核流程的帖子。" });
  await logout(page);

  // A different user reports it.
  await register(page);
  await page.goto(path);
  await page.getByText("⚑ 举报").click();
  await page.getByLabel("原因").selectOption({ index: 0 });
  await page.getByPlaceholder("补充说明（可选）").fill("e2e report");
  await page.getByRole("button", { name: "提交举报" }).click();
  await expect(page).toHaveURL(/reported=1/);
  await expect(page.getByText("感谢你的举报")).toBeVisible();
  await logout(page);

  // Admin sees the case and removes the post.
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin");
  const kase = page.getByTestId("moderation-case").filter({ hasText: title });
  await expect(kase).toBeVisible();
  await expect(kase).toContainText("e2e report");
  await kase.getByRole("button", { name: "删除", exact: true }).click();
  await expect(page.getByTestId("moderation-case").filter({ hasText: title })).toHaveCount(0);

  // Anonymous visitor: the post is gone from the detail page and the feed.
  const origin = new URL(page.url()).origin;
  const anon = await browser.newContext({ locale: "zh-CN", baseURL: origin });
  const anonPage = await anon.newPage();
  const res = await anonPage.goto(path);
  expect(res?.status()).toBe(404);
  await anonPage.goto("/");
  await expect(anonPage.getByText(title)).toHaveCount(0);
  await anon.close();
});
