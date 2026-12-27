import { z } from "zod";

/**
 * A date as a `Date`, an ISO string or epoch milliseconds. Coercion alone
 * would read `null` and a boolean as 1970.
 */
export const dateSchema = z
  .union([z.date(), z.string(), z.number()])
  .pipe(z.coerce.date());
