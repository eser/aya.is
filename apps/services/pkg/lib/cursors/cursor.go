package cursors

const (
	defaultLimit = 20
	// maxLimit bounds one page: the web client asks for at most 24 rows, and an unbounded value both wraps when
	// it is narrowed to int32 for SQL and lets a single request read the whole table.
	maxLimit = 100

	defaultSortBy  = "created_at"
	defaultSortDir = "asc"
)

type Cursor struct {
	Filters map[string]string

	Offset *string
	Seed   string

	SortBy  string
	SortDir string

	Limit int
}

func boundedLimit(limit int) int32 {
	if limit <= 0 {
		return defaultLimit
	}

	if limit > maxLimit {
		return maxLimit
	}

	return int32(limit)
}

// PageLimit bounds the mutable limit before passing it to SQL.
func (c *Cursor) PageLimit() int32 {
	return boundedLimit(c.Limit)
}

func NewCursor(limit int, offset *string) *Cursor {
	return &Cursor{
		Limit:  int(boundedLimit(limit)),
		Offset: offset,
		Seed:   "",

		SortBy:  defaultSortBy,
		SortDir: defaultSortDir,

		Filters: make(map[string]string),
	}
}
