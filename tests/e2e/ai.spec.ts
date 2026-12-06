import { expect, test } from "@playwright/test";
import { askAi, register, uniq } from "./helpers";

test("external results show source + original link and exclude policy-gated fixtures", async ({ page }) => {
  await page.goto("/ai");
  await askAi(page, "这周末万锦有没有喝茶或桌游的活动？");

  const external = page.getByTestId("ai-external-results");
  await expect(external).toBeVisible();
  await expect(external.getByText("来源: mock-events").first()).toBeVisible();
  const link = external.getByRole("link", { name: /查看原文/ }).first();
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", /^https:\/\//);

  // Commercial solicitation and prompt-injection fixtures are filtered by the policy gate.
  await expect(page.getByText("优惠套餐")).toHaveCount(0);
  await expect(page.getByText("Tea night")).toHaveCount(0);
});

test("zero-result query → draft preview; nothing is published until the user confirms", async ({ page }) => {
  await register(page);
  const token = uniq("nx");
  const query = `${token} 火星潜水`;

  await page.goto("/ai");
  await askAi(page, query);
  await expect(page.getByText("没有找到符合条件的内容")).toBeVisible();

  await page.getByRole("button", { name: /帮我起草邀请/ }).click();
  const draft = page.getByTestId("ai-draft-preview");
  await expect(draft).toBeVisible();
  await expect(draft.getByText("邀请草稿（未发布）")).toBeVisible();
  const draftTitle = await draft.getByRole("textbox").first().inputValue();
  expect(draftTitle.length).toBeGreaterThan(1);

  // Make the title unique so we can prove it does not exist before confirming.
  const title = `${draftTitle.slice(0, 60)} ${token}`;
  await draft.getByRole("textbox").first().fill(title);
  const check = await page.context().newPage();
  await check.goto(`/search?q=${encodeURIComponent(token)}`);
  await expect(check.getByText("没有找到相关帖子。")).toBeVisible();
  await check.close();

  await draft.getByRole("button", { name: "确认并发布到社区" }).click();
  await expect(page).toHaveURL(/\/p\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText("AI draft · user confirmed")).toBeVisible();
});
