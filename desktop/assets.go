package main

import (
	"embed"
	"io/fs"
)

//go:embed all:frontend_dist
var rawFrontendDist embed.FS

func frontendAssetsFS() fs.FS {
	sub, err := fs.Sub(rawFrontendDist, "frontend_dist")
	if err != nil {
		return rawFrontendDist
	}
	return sub
}
