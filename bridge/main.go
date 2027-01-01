// Private tailnet-only HTTPS or Funnel-only public HTTPS.
// The upstream is always a distinct, authenticated phone listener (never desktop 8770).
package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/skip2/go-qrcode"
	"tailscale.com/tsnet"
)

var mu sync.Mutex

func emit(key, value string) {
	mu.Lock()
	defer mu.Unlock()
	json.NewEncoder(os.Stdout).Encode(map[string]string{key: value})
}

func emitErr(code, detail string) {
	mu.Lock()
	defer mu.Unlock()
	json.NewEncoder(os.Stdout).Encode(map[string]string{"error": code, "detail": detail})
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "qr" {
		text, _ := io.ReadAll(io.LimitReader(os.Stdin, 2048))
		png, err := qrcode.Encode(string(text), qrcode.Medium, 320)
		if err != nil {
			os.Exit(2)
		}
		os.Stdout.Write(png)
		return
	}
	if (len(os.Args) != 3 && len(os.Args) != 4) || !regexp.MustCompile("^[0-9]{1,5}$").MatchString(os.Args[1]) {
		os.Exit(2)
	}
	mode := "tailnet"
	if len(os.Args) == 4 {
		if os.Args[3] != "funnel" {
			os.Exit(2)
		}
		mode = "funnel"
	}

	addr, _ := url.Parse("http://127.0.0.1:" + os.Args[1])
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() { bufio.NewReader(os.Stdin).ReadString('\n'); cancel() }()

	server := &tsnet.Server{Hostname: "tribody", Dir: os.Args[2], UserLogf: func(format string, args ...any) {
		line := fmt.Sprintf(format, args...)
		if strings.HasPrefix(line, "To start this tsnet server") {
			for _, word := range strings.Fields(line) {
				if strings.HasPrefix(word, "https://login.tailscale.com/") || strings.HasPrefix(word, "https://controlplane.tailscale.com/") {
					emit("login", word)
				}
			}
		}
	}}
	defer server.Close()

	st, err := server.Up(ctx)
	if err != nil {
		emitErr("connect", err.Error())
		return
	}
	host := strings.TrimSuffix(st.Self.DNSName, ".")
	if len(server.CertDomains()) == 0 {
		emitErr("cert", "https certificates not enabled")
		return
	}

	var ln net.Listener
	if mode == "funnel" {
		ln, err = server.ListenFunnel("tcp", ":443", tsnet.FunnelOnly())
		if err != nil {
			low := strings.ToLower(err.Error())
			if strings.Contains(low, "funnel") || strings.Contains(low, "nodeattr") || strings.Contains(low, "access") || strings.Contains(low, "not enabled") || strings.Contains(low, "allowed") {
				emitErr("funnel_acl", err.Error())
			} else if strings.Contains(low, "https") || strings.Contains(low, "cert") {
				emitErr("cert", err.Error())
			} else {
				emitErr("funnel", err.Error())
			}
			return
		}
	} else {
		ln, err = server.ListenTLS("tcp", ":443")
		if err != nil {
			emitErr("https", err.Error())
			return
		}
	}
	defer ln.Close()

	proxy := &httputil.ReverseProxy{Rewrite: func(r *httputil.ProxyRequest) {
		r.SetURL(addr)
		r.Out.Host = host
	}}
	srv := http.Server{
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       90 * time.Second,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.EqualFold(r.Host, host) && !strings.EqualFold(r.Host, host+":443") {
				http.Error(w, "Forbidden", 403)
				return
			}
			proxy.ServeHTTP(w, r)
		}),
	}
	emit("host", host)
	go func() { <-ctx.Done(); srv.Close() }()
	if e := srv.Serve(ln); e != http.ErrServerClosed {
		emitErr("serve", e.Error())
	}
}
