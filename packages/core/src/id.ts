let sequence = 0
const session = Math.floor(Math.random() * 36 ** 4)
  .toString(36)
  .padStart(4, '0')

/** Short ids that sort by creation order within a session, e.g. `n_0k3f_1c2`. */
export const createId = (prefix: string): string =>
  `${prefix}_${session}_${(++sequence).toString(36)}`
