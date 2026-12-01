package room

import "sync"

// Client is one WebSocket connection. The ws package pumps Send to the socket.
type Client struct {
	Send   chan []byte
	Closed chan struct{}
	once   sync.Once
}

func NewClient() *Client {
	return &Client{Send: make(chan []byte, 64), Closed: make(chan struct{})}
}

// push queues a message without blocking. A client that cannot keep up is dropped.
func (c *Client) push(b []byte) {
	select {
	case <-c.Closed:
	case c.Send <- b:
	default:
		c.Close()
	}
}

func (c *Client) Close() { c.once.Do(func() { close(c.Closed) }) }
