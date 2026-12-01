package room

import "time"

const (
	// leadTime gives clients time to receive the schedule before the first countdown starts.
	leadTime = 1500 * time.Millisecond
	// shotGap is the pause after each capture (flash + preview) before the next countdown.
	shotGap = 2500 * time.Millisecond
	// uploadGrace is how long after the last shot the server waits for uploads.
	uploadGrace = 20 * time.Second
	// disconnectGrace is how long a peer can be gone during a session before returning to lobby.
	disconnectGrace = 30 * time.Second
)

// buildSchedule spaces shots evenly: each shot gets its own full countdown.
func buildSchedule(now time.Time, countdown int, indexes []int) []ScheduleItem {
	cd := time.Duration(countdown) * time.Second
	items := make([]ScheduleItem, len(indexes))
	t := now.Add(leadTime)
	for i, idx := range indexes {
		if i > 0 {
			t = t.Add(shotGap)
		}
		t = t.Add(cd)
		items[i] = ScheduleItem{Index: idx, At: t.UnixMilli()}
	}
	return items
}
