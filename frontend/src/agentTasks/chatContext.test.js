import {
  buildAssistantHistoryContent,
  buildRequestContextFromHistory,
  extractAssistantContext,
  historyEntryToChatMessage,
} from "./chatContext";

describe("chatContext", () => {
  test("extracts IDs from tool results", () => {
    const context = extractAssistantContext({
      tool_results: [
        {
          skill: "find_applications",
          success: true,
          result: {
            results: [{ application_id: 41, name: "Avery Vasquez" }],
          },
        },
        {
          skill: "rental.run_screening",
          success: true,
          screening_id: 88,
          application_id: 41,
        },
      ],
    });

    expect(context.application_id).toBe(41);
    expect(context.screening_id).toBe(88);
    expect(context.entity_type).toBe("screening");
    expect(context.entity_id).toBe(88);
  });

  test("serializes assistant content with context marker", () => {
    const content = buildAssistantHistoryContent("Screening created.", {
      application_id: 77,
      screening_id: 99,
    });

    expect(content).toContain("Screening created.");
    expect(content).toContain("[[ONYX_CONTEXT]]");
    expect(content).toContain("\"application_id\":77");
    expect(content).toContain("\"screening_id\":99");
  });

  test("historyEntryToChatMessage preserves role and embeds assistant context", () => {
    const assistantMessage = historyEntryToChatMessage({
      role: "assistant",
      text: "Consent sent.",
      context: { screening_id: 73, application_id: 12 },
    });
    const userMessage = historyEntryToChatMessage({
      role: "user",
      text: "Send consent now",
    });

    expect(assistantMessage.role).toBe("assistant");
    expect(assistantMessage.content).toContain("[[ONYX_CONTEXT]]");
    expect(userMessage).toEqual({ role: "user", content: "Send consent now" });
  });

  test("buildRequestContextFromHistory returns latest bounded context", () => {
    const history = [
      {
        role: "assistant",
        text: "Found application.",
        context: { application_id: 12, entity_type: "application", entity_id: 12 },
      },
      {
        role: "assistant",
        content:
          'Screening created.\n\n[[ONYX_CONTEXT]]{"application_id":12,"screening_id":27,"entity_type":"screening","entity_id":27}',
      },
    ];

    const requestContext = buildRequestContextFromHistory(history, { task_id: 444 });
    expect(requestContext.application_id).toBe(12);
    expect(requestContext.screening_id).toBe(27);
    expect(requestContext.task_id).toBe(444);
    expect(requestContext.entity_type).toBe("screening");
    expect(requestContext.entity_id).toBe(27);
  });
});

