import "server-only";
import { revalidatePath } from "next/cache";

/** Invalidate all rendered routes after a mutation so every view is fresh. */
export function mutated() {
  revalidatePath("/", "layout");
}
