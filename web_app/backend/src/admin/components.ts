import { ComponentLoader } from "adminjs";
import path from "node:path";

// The JSX files are copied next to the compiled code (nest-cli assets) and bundled by AdminJS.
const directory = path.join(import.meta.dirname, "components");

export const componentLoader = new ComponentLoader();
export const components = {
  Home: componentLoader.add("Home", path.join(directory, "home")),
  StaffPage: componentLoader.add("StaffPage", path.join(directory, "staff-page")),
  ContentPage: componentLoader.add("ContentPage", path.join(directory, "content-page")),
  PlayersPage: componentLoader.add("PlayersPage", path.join(directory, "players-page")),
  ExportsPage: componentLoader.add("ExportsPage", path.join(directory, "exports-page")),
  MessagesPage: componentLoader.add("MessagesPage", path.join(directory, "messages-page")),
  ShopPage: componentLoader.add("ShopPage", path.join(directory, "shop-page")),
  PublicSitePage: componentLoader.add("PublicSitePage", path.join(directory, "public-site-page")),
  AuditLog: componentLoader.add("AuditLog", path.join(directory, "audit-log")),
};
// Replaces AdminJS's flat "Pages" list with the grouped navigation.
componentLoader.override("SidebarPages", path.join(directory, "sidebar-pages"));
componentLoader.override("SidebarResourceSection", path.join(directory, "empty"));
