import type { NativeRouteProps } from "./registry";
import LegalDoc from "@/components/site/LegalDoc";

export default function CookiesPage(props: NativeRouteProps) {
  return <LegalDoc {...props} path="/cookies/" />;
}
