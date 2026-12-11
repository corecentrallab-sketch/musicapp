import { createRouter } from "@tanstack/react-router";

import NotFoundPage from "~/components/NotFoundPage";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    defaultPreload: "intent",
    scrollRestoration: true,
    // G1: the router-level fallback must be the same real 404 page as the root
    // route's, so no unmatched URL can land on a bare "Not found" paragraph.
    defaultNotFoundComponent: NotFoundPage,
  });
}
