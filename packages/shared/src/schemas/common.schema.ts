import { z } from 'zod';
import { ERROR_CODES } from '../errors/index.js';
import { validatePolygonRing } from '../geo/index.js';

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Must be a valid 24-character hex ObjectId');

export const geoPointSchema = z
  .object({
    type: z.literal('Point'),
    coordinates: z
      .tuple([
        z.number().min(-180, 'Longitude must be >= -180').max(180, 'Longitude must be <= 180'),
        z.number().min(-90, 'Latitude must be >= -90').max(90, 'Latitude must be <= 90'),
      ]),
  })
  .strict();

const coordinatePairSchema = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
]);

export const geoPolygonSchema = z
  .object({
    type: z.literal('Polygon'),
    coordinates: z
      .array(
        z
          .array(coordinatePairSchema)
          .min(4, 'Polygon ring must contain at least 4 coordinates')
          .superRefine((ring, ctx) => {
            const check = validatePolygonRing(ring);
            if (!check.valid) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: check.reason,
              });
            }
          })
      )
      .min(1, 'Polygon must contain at least one outer ring'),
  })
  .strict();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.string().trim().min(1).max(64).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const responseMetaSchema = z.object({
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).optional(),
  total: z.number().int().min(0).optional(),
  totalPages: z.number().int().min(0).optional(),
  requestId: z.string().min(1),
});

export function createApiResponseSchema<TData extends z.ZodTypeAny>(
  dataSchema: TData
) {
  return z.object({
    success: z.literal(true),
    message: z.string(),
    data: dataSchema,
    meta: responseMetaSchema,
  });
}

const errorCodeValues = Object.values(ERROR_CODES) as [
  (typeof ERROR_CODES)[keyof typeof ERROR_CODES],
  ...(typeof ERROR_CODES)[keyof typeof ERROR_CODES][],
];

export const apiErrorResponseSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  error: z.object({
    code: z.enum(errorCodeValues),
    details: z
      .union([
        z.record(z.unknown()),
        z.array(z.object({ path: z.string(), message: z.string() })),
      ])
      .optional(),
  }),
  meta: z.object({
    requestId: z.string().min(1),
  }),
});

export type PaginationQueryInput = z.infer<typeof paginationQuerySchema>;
