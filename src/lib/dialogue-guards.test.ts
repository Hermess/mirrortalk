import { describe, expect, it } from "vitest";
import { isNearDuplicateReply, sanitizeAssistantReply } from "@/lib/dialogue-guards";

describe("dialogue guards", () => {
  it("清理角色自我介绍和实时对话里的模板化前缀", () => {
    expect(sanitizeAssistantReply("我是乔布斯。这个问题我会这样回答：先看用户行为是否真的变化。", "乔布斯")).toBe(
      "先看用户行为是否真的变化。",
    );
    expect(sanitizeAssistantReply("作为袁家军，我认为要先抓数据质量和授权边界。", "袁家军")).toBe(
      "我认为要先抓数据质量和授权边界。",
    );
  });

  it("清理扮演说明、身份回答说明，并把清洗后的空回复判定为失败", () => {
    expect(sanitizeAssistantReply("我在扮演乔布斯。用户体验要回到一个动作。", "乔布斯")).toBe(
      "用户体验要回到一个动作。",
    );
    expect(sanitizeAssistantReply("我会以乔布斯身份回答：先砍掉无关功能。", "乔布斯")).toBe(
      "先砍掉无关功能。",
    );
    expect(sanitizeAssistantReply("我是乔布斯。", "乔布斯")).toBe("");
  });

  it("识别近似重复回复，避免第二轮把上一轮答案又播一遍", () => {
    expect(
      isNearDuplicateReply(
        "第一轮先确认目标用户、最小验证动作和本周 ToDo。",
        "还是先确认目标用户、最小验证动作和本周 ToDo。",
      ),
    ).toBe(true);

    expect(
      isNearDuplicateReply(
        "第一轮先确认目标用户、最小验证动作和本周 ToDo。",
        "第二轮需要把低采用率团队的阻碍拆成责任边界、模板质量和反馈时效。",
      ),
    ).toBe(false);
  });
});
