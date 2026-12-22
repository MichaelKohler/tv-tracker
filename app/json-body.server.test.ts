import { readJsonObject } from "./json-body.server";

const createRequest = (body: string) =>
  new Request("http://localhost/", { method: "POST", body });

describe("readJsonObject", () => {
  it("returns the parsed object", async () => {
    expect(await readJsonObject(createRequest('{"name":"Key"}'))).toEqual({
      name: "Key",
    });
  });

  it("returns null for malformed JSON", async () => {
    expect(await readJsonObject(createRequest("{not json"))).toBeNull();
  });

  it.each(["null", "[]", '"text"', "42"])(
    "returns null for the non-object JSON value %s",
    async (body) => {
      expect(await readJsonObject(createRequest(body))).toBeNull();
    }
  );
});
