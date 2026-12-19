import type { NativeRouteProps } from "./registry";
import LegalDoc from "@/components/site/LegalDoc";

export default function TermsPage(props: NativeRouteProps) {
  return <LegalDoc {...props} path="/terms/" />;
}
