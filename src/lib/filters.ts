// Filter rules and vacation reply as the settings page edits them. The server
// turns them into a Sieve script (server/mail/sieve.ts).
import * as v from 'valibot';

const text = (max: number) => v.pipe(v.string(), v.maxLength(max));
const day = v.union([v.literal(''), v.pipe(v.string(), v.isoDate())]);

export const conditionSchema = v.object({
	field: v.picklist(['from', 'to', 'subject', 'list']),
	op: v.picklist(['contains', 'not-contains', 'is']),
	value: text(500)
});

export const filterSchema = v.object({
	id: text(64),
	name: text(200),
	enabled: v.boolean(),
	/** all conditions must match, or any one */
	match: v.picklist(['all', 'any']),
	conditions: v.pipe(v.array(conditionSchema), v.maxLength(20)),
	actions: v.object({
		/** folder path; empty = stays in Inbox */
		moveTo: text(500),
		markRead: v.boolean(),
		star: v.boolean(),
		forwardTo: v.union([v.literal(''), v.pipe(v.string(), v.trim(), v.email())]),
		delete: v.boolean()
	}),
	/** skip the filters after this one */
	stop: v.boolean()
});

export const rulesSchema = v.object({
	vacation: v.object({
		enabled: v.boolean(),
		subject: text(300),
		body: text(10_000),
		/** reply to the same sender at most once in this many days */
		days: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(30)),
		/** YYYY-MM-DD or empty */
		start: day,
		end: day
	}),
	filters: v.pipe(v.array(filterSchema), v.maxLength(200))
});

export type Condition = v.InferOutput<typeof conditionSchema>;
export type Filter = v.InferOutput<typeof filterSchema>;
export type FilterRules = v.InferOutput<typeof rulesSchema>;

export const FIELD_LABELS: Record<Condition['field'], string> = {
	from: 'From',
	to: 'To or Cc',
	subject: 'Subject',
	list: 'Mailing list'
};

export const OP_LABELS: Record<Condition['op'], string> = {
	contains: 'contains',
	'not-contains': 'does not contain',
	is: 'is exactly'
};

export const newFilter = (): Filter => ({
	id: crypto.randomUUID(),
	name: '',
	enabled: true,
	match: 'all',
	conditions: [{ field: 'from', op: 'contains', value: '' }],
	actions: { moveTo: '', markRead: false, star: false, forwardTo: '', delete: false },
	stop: true
});
