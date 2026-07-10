# Kanbo

A Trello-style board app. Node, Express and MongoDB on the back end, React and
Vite on the front end.

Ordering uses fractional positions: a card or list stores a float, and dropping
an item between two neighbours stores the midpoint of their positions, so a drag
rewrites a single document instead of renumbering everything after it. When the
gap between neighbours falls below 1e-6 the siblings are renumbered on evenly
spaced integers.

This README is filled in properly at the end of the build.
