import { handle } from "./handler.js";
export default {
  fetch(request, env) {
    return new URL(request.url).pathname === "/webhook"
      ? handle(request, env)
      : new Response(null, { status: 404 });
  },
};
