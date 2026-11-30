import { expect, test } from "bun:test";
import { createPublicKey, verify } from "node:crypto";
import { mcpCallerKey, signJwtEs256 } from "@agenteschat/engine";
import { OpenAPIHono } from "@hono/zod-openapi";
import { registerJwks } from "../src/jwks";

const SECRET = "j".repeat(48);

test("/.well-known/jwks.json: the caller key's public half as JSON, with no private member, which checks its statements", async () => {
  const app = new OpenAPIHono();
  registerJwks(app, { AGENTES_SECRET: SECRET });
  const res = await app.request("/.well-known/jwks.json");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toStartWith("application/json");
  const { keys } = (await res.json()) as { keys: Record<string, string>[] };
  expect(keys).toHaveLength(1);
  const [jwk = {}] = keys;
  expect(Object.keys(jwk).sort()).toEqual(["alg", "crv", "kid", "kty", "use", "x", "y"]);
  expect(jwk).not.toHaveProperty("d");
  expect(jwk).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig" });

  // A statement the instance signs verifies with the key served, found by its `kid`.
  const statement = signJwtEs256({ aud: "gate.example.com", tool: "t" }, mcpCallerKey(SECRET));
  const [header = "", payload = "", signature = ""] = statement.split(".");
  expect(JSON.parse(Buffer.from(header, "base64url").toString()).kid).toBe(jwk.kid);
  const key = createPublicKey({ key: jwk, format: "jwk" });
  expect(
    verify(
      "sha256",
      Buffer.from(`${header}.${payload}`),
      { key, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  ).toBe(true);
});
