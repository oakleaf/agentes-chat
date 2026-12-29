import { expect, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing";
import { doorReturn } from "../src/lib/door-sign-in";

setupDom();

test("a sign-in window the browser leaves open says to go back, in place of the start page's mark", () => {
  const close = window.close;
  window.close = () => {};
  document.body.innerHTML = '<div id="root"><div class="boot" aria-hidden="true"><img alt="" /></div></div>';
  window.history.replaceState(null, "", "/door-return?code=c&state=s");
  try {
    expect(doorReturn()).toBe(true);
    expect(document.querySelector("#root")?.textContent).toBe("Signed in. Go back to the Agentes tab.");
    expect(document.querySelector("#root img")).toBeNull();
  } finally {
    window.close = close;
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
  }
});
