import assert from "node:assert/strict";
import test from "node:test";
import { ServerAvailability } from "../src/server-availability.mjs";
import { product } from "../src/product.mjs";

test("server availability tolerates one missed check and recovers after one valid reply", async () => {
  const origin = "https://example.test";
  let response = () => Response.json({ service: "home_theater", desktopProtocol: product.protocol });
  let requests = 0;
  const snapshots = [];
  const availability = new ServerAvailability(async (url, options) => {
    requests++;
    assert.equal(url, origin + "/api/desktop/info");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    return response();
  });
  const refresh = () => availability.refresh([origin], snapshot => snapshots.push(snapshot));

  await Promise.all([refresh(), refresh()]);
  assert.equal(requests, 1);
  assert.equal(availability.snapshot()[origin], "online");

  response = () => { throw new TypeError("disconnected"); };
  await refresh();
  assert.equal(availability.snapshot()[origin], "online");
  await refresh();
  assert.equal(availability.snapshot()[origin], "offline");

  response = () => new Response(null, { status: 426 });
  await refresh();
  assert.equal(availability.snapshot()[origin], "incompatible");
  response = () => Response.json({ service: "home_theater", desktopProtocol: product.protocol });
  await refresh();
  assert.deepEqual(snapshots.map(snapshot => snapshot[origin]), ["online", "offline", "incompatible", "online"]);
});

test("a background response cannot replace a newer successful connection", async () => {
  const origin = "https://example.test";
  const response = Promise.withResolvers();
  const snapshots = [];
  const publish = snapshot => snapshots.push(snapshot);
  const availability = new ServerAvailability(() => response.promise);

  const refresh = availability.refresh([origin], publish);
  availability.recordSuccess(origin, publish);
  response.resolve(new Response(null, { status: 426 }));
  await refresh;

  assert.deepEqual(snapshots, [{ [origin]: "online" }]);
  assert.equal(availability.snapshot()[origin], "online");
});
