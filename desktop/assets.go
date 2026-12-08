package main

import (
	"embed"
	"io/fs"
)

//go:embed all:frontend_dist
var rawFrontendDist embed.FS

//go:embed build/appicon.png
var appIconPNG []byte

//go:embed build/trayicon.png
var trayIconPNG []byte

func frontendAssetsFS() fs.FS {
	sub, err := fs.Sub(rawFrontendDist, "frontend_dist")
	if err != nil {
		return rawFrontendDist
	}
	return sub
}
