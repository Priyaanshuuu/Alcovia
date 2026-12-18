import { describe, expect, it } from "vitest";
import { GET } from "../../app/tools/route";
import { TOOL_NAMES } from "@/domain/types";

describe("GET /tools route handler", () => {
  it("returns the success envelope with all 8 tools", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");

    const body = await response.json();

    expect(body).toHaveProperty("ok", true);
    expect(body).toHaveProperty("data.tools");
    expect(body.data.tools).toHaveLength(8);
    expect(body.data.tools.map((tool: { name: string }) => tool.name)).toEqual([
      ...TOOL_NAMES,
    ]);
  });

  it("returns no error envelope on success", async () => {
    const body = await (await GET()).json();

    expect(body).not.toHaveProperty("error");
    expect(Object.keys(body).sort()).toEqual(["data", "ok"]);
  });
});
