import type { NativeRouteProps } from "./registry";
import LegalDoc from "@/components/site/LegalDoc";

export default function PrivacyPage(props: NativeRouteProps) {
  return <LegalDoc {...props} path="/privacy/" />;
}
