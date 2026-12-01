package storage

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"github.com/minio/minio-go/v7/pkg/lifecycle"
)

type Minio struct {
	c      *minio.Client
	bucket string
}

func NewMinio(ctx context.Context, endpoint, access, secret, bucket string, useSSL bool) (*Minio, error) {
	c, err := minio.New(endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(access, secret, ""),
		Secure: useSSL,
	})
	if err != nil {
		return nil, err
	}
	// Fail fast (and let docker restart us) when the dbserver is unreachable.
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	exists, err := c.BucketExists(ctx, bucket)
	if err != nil {
		return nil, fmt.Errorf("check bucket %q: %w", bucket, err)
	}
	if !exists {
		if err := c.MakeBucket(ctx, bucket, minio.MakeBucketOptions{}); err != nil {
			return nil, fmt.Errorf("create bucket %q (make it manually or allow s3:CreateBucket): %w", bucket, err)
		}
		slog.Info("bucket created", "bucket", bucket)
	}
	// Safety net in case the server restarts before the janitor runs.
	cfg := lifecycle.NewConfiguration()
	cfg.Rules = []lifecycle.Rule{
		{ID: "raw-1d", Status: "Enabled", RuleFilter: lifecycle.Filter{Prefix: "raw/"}, Expiration: lifecycle.Expiration{Days: 1}},
		{ID: "results-7d", Status: "Enabled", RuleFilter: lifecycle.Filter{Prefix: "results/"}, Expiration: lifecycle.Expiration{Days: 7}},
	}
	if err := c.SetBucketLifecycle(ctx, bucket, cfg); err != nil {
		slog.Warn("could not set bucket lifecycle", "err", err)
	}
	return &Minio{c: c, bucket: bucket}, nil
}

func (m *Minio) Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error {
	_, err := m.c.PutObject(ctx, m.bucket, key, r, size, minio.PutObjectOptions{ContentType: contentType})
	return err
}

func (m *Minio) Get(ctx context.Context, key string) (io.ReadCloser, ObjectInfo, error) {
	info, err := m.Stat(ctx, key)
	if err != nil {
		return nil, ObjectInfo{}, err
	}
	obj, err := m.c.GetObject(ctx, m.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, ObjectInfo{}, err
	}
	return obj, info, nil
}

func (m *Minio) Stat(ctx context.Context, key string) (ObjectInfo, error) {
	st, err := m.c.StatObject(ctx, m.bucket, key, minio.StatObjectOptions{})
	if err != nil {
		if minio.ToErrorResponse(err).Code == "NoSuchKey" {
			return ObjectInfo{}, ErrNotFound
		}
		return ObjectInfo{}, err
	}
	return ObjectInfo{Size: st.Size, ContentType: st.ContentType, LastModified: st.LastModified}, nil
}

func (m *Minio) DeletePrefix(ctx context.Context, prefix string) error {
	objs := m.c.ListObjects(ctx, m.bucket, minio.ListObjectsOptions{Prefix: prefix, Recursive: true})
	for e := range m.c.RemoveObjects(ctx, m.bucket, objs, minio.RemoveObjectsOptions{}) {
		if e.Err != nil {
			return e.Err
		}
	}
	return nil
}
