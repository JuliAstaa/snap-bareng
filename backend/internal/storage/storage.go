// Package storage stores photo and result files. Production uses MinIO; dev can use local disk.
package storage

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/url"
	"strconv"
	"time"
)

var ErrNotFound = errors.New("object not found")

type ObjectInfo struct {
	Size         int64
	ContentType  string
	LastModified time.Time
}

type Store interface {
	Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error
	Get(ctx context.Context, key string) (io.ReadCloser, ObjectInfo, error)
	Stat(ctx context.Context, key string) (ObjectInfo, error)
	DeletePrefix(ctx context.Context, prefix string) error
}

// Signer produces short-lived signed URLs to /api/files/{key}. The backend streams the
// object from the private bucket, so MinIO never has to be reachable from the internet
// and the browser can draw the image on a canvas without CORS issues.
type Signer struct {
	Secret []byte
}

func (s Signer) sign(key string, exp int64) string {
	m := hmac.New(sha256.New, s.Secret)
	fmt.Fprintf(m, "%s\n%d", key, exp)
	return hex.EncodeToString(m.Sum(nil))[:32]
}

// URL returns a relative URL valid for ttl.
func (s Signer) URL(key string, ttl time.Duration) string {
	exp := time.Now().Add(ttl).Unix()
	q := url.Values{}
	q.Set("exp", strconv.FormatInt(exp, 10))
	q.Set("sig", s.sign(key, exp))
	return "/api/files/" + key + "?" + q.Encode()
}

func (s Signer) Verify(key, expStr, sig string) bool {
	exp, err := strconv.ParseInt(expStr, 10, 64)
	if err != nil || time.Now().Unix() > exp {
		return false
	}
	return hmac.Equal([]byte(sig), []byte(s.sign(key, exp)))
}
