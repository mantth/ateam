package broker

import (
	"context"
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
	"github.com/songsong/ateam/backend/internal/domain"
)

const redisChannel = "ateam:events"

type Subscriber struct {
	TeamID string // empty means all teams (Human Commander view)
	Ch     chan domain.Event
}

type Broker struct {
	mu          sync.RWMutex
	subs        map[*Subscriber]struct{}
	onlineUntil map[string]time.Time
	onlineTTL   time.Duration

	rdb    *redis.Client
	cancel context.CancelFunc
}

func New(redisURL string, onlineTTL time.Duration) *Broker {
	if onlineTTL <= 0 {
		onlineTTL = 45 * time.Second
	}
	b := &Broker{
		subs:        make(map[*Subscriber]struct{}),
		onlineUntil: make(map[string]time.Time),
		onlineTTL:   onlineTTL,
	}

	if redisURL != "" {
		opt, err := redis.ParseURL(redisURL)
		if err != nil {
			log.Printf("[broker] invalid REDIS_URL (%v), falling back to in-memory broker", err)
		} else {
			rdb := redis.NewClient(opt)
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			if err := rdb.Ping(ctx).Err(); err != nil {
				log.Printf("[broker] redis ping failed (%v), falling back to in-memory broker", err)
				_ = rdb.Close()
			} else {
				log.Printf("[broker] connected to Redis Pub/Sub at %s", opt.Addr)
				b.rdb = rdb
				subCtx, subCancel := context.WithCancel(context.Background())
				b.cancel = subCancel
				go b.listenRedis(subCtx)
			}
			cancel()
		}
	}

	return b
}

func (b *Broker) Backend() string {
	if b.rdb != nil {
		return "redis"
	}
	return "memory"
}

func (b *Broker) Close() {
	if b.cancel != nil {
		b.cancel()
	}
	if b.rdb != nil {
		_ = b.rdb.Close()
	}
}

func (b *Broker) Subscribe(teamID string) *Subscriber {
	sub := &Subscriber{
		TeamID: teamID,
		Ch:     make(chan domain.Event, 64),
	}
	b.mu.Lock()
	b.subs[sub] = struct{}{}
	b.mu.Unlock()
	return sub
}

func (b *Broker) Unsubscribe(sub *Subscriber) {
	b.mu.Lock()
	if _, ok := b.subs[sub]; ok {
		delete(b.subs, sub)
		close(sub.Ch)
	}
	b.mu.Unlock()
}

func (b *Broker) Publish(ev domain.Event) {
	if ev.Timestamp.IsZero() {
		ev.Timestamp = time.Now().UTC()
	}
	if b.rdb != nil {
		data, err := json.Marshal(ev)
		if err == nil {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			err = b.rdb.Publish(ctx, redisChannel, data).Err()
			cancel()
			if err == nil {
				return
			}
			log.Printf("[broker] redis publish error (%v), falling back to local dispatch", err)
		}
	}
	b.dispatchLocal(ev)
}

func (b *Broker) dispatchLocal(ev domain.Event) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	for sub := range b.subs {
		if sub.TeamID != "" && ev.TeamID != "" && sub.TeamID != ev.TeamID {
			continue
		}
		select {
		case sub.Ch <- ev:
		default:
			// Drop slow subscriber event instead of blocking publishers.
		}
	}
}

func (b *Broker) listenRedis(ctx context.Context) {
	pubsub := b.rdb.Subscribe(ctx, redisChannel)
	defer pubsub.Close()
	ch := pubsub.Channel()
	for {
		select {
		case <-ctx.Done():
			return
		case msg, ok := <-ch:
			if !ok {
				return
			}
			var ev domain.Event
			if err := json.Unmarshal([]byte(msg.Payload), &ev); err != nil {
				continue
			}
			b.dispatchLocal(ev)
		}
	}
}

func (b *Broker) MarkOnline(agentID string) {
	b.mu.Lock()
	b.onlineUntil[agentID] = time.Now().UTC().Add(b.onlineTTL)
	b.mu.Unlock()
	if b.rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		_ = b.rdb.Set(ctx, "ateam:presence:"+agentID, "1", b.onlineTTL).Err()
		cancel()
	}
}

func (b *Broker) MarkOffline(agentID string) {
	b.mu.Lock()
	delete(b.onlineUntil, agentID)
	b.mu.Unlock()
	if b.rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		_ = b.rdb.Del(ctx, "ateam:presence:"+agentID).Err()
		cancel()
	}
}

func (b *Broker) IsOnline(agentID string, lastSeen *time.Time) bool {
	if b.rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
		n, err := b.rdb.Exists(ctx, "ateam:presence:"+agentID).Result()
		cancel()
		if err == nil && n > 0 {
			return true
		}
	}
	b.mu.RLock()
	until, ok := b.onlineUntil[agentID]
	b.mu.RUnlock()
	if ok && time.Now().UTC().Before(until) {
		return true
	}
	if lastSeen != nil && time.Since(*lastSeen) < b.onlineTTL {
		return true
	}
	return false
}
