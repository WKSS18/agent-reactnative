import { expect, test } from "@jest/globals";
import { parseSseBlock } from "../src/data/sse";

test("parses multiline SSE JSON", () => {
  expect(parseSseBlock('event: delta\ndata: {"content":"ok"}')).toEqual({ event: "delta", data: { content: "ok" } });
});

test("ignores heartbeat", () => expect(parseSseBlock(": ping")).toBeNull());
