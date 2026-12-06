// ChessKing Host portable launcher. No Go or Node installation required by the user.
package main

import (
	"bufio"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "Erro:", err)
		if len(os.Args) == 1 {
			fmt.Println("Pressione Enter para fechar.")
			_, _ = bufio.NewReader(os.Stdin).ReadString('\n')
		}
		os.Exit(1)
	}
}

func run() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	root := filepath.Dir(exe)
	node := filepath.Join(root, "runtime", "node.exe")
	server := filepath.Join(root, "server.js")
	for _, p := range []string{node, server, filepath.Join(root, "frontend", "index.html")} {
		if fi, e := os.Stat(p); e != nil || fi.IsDir() {
			return fmt.Errorf("arquivo ausente: %s. Extraia o ZIP completo.", p)
		}
	}
	lan, noBrowser, selected := false, false, false
	port, lanPort := 8080, 8081
	for _, a := range os.Args[1:] {
		switch a {
		case "--local":
			if selected {
				return errors.New("escolha apenas um modo")
			}
			selected = true
		case "--lan":
			if selected {
				return errors.New("escolha apenas um modo")
			}
			selected = true
			lan = true
		case "--no-browser":
			noBrowser = true
		case "--check":
			if len(os.Args) != 2 {
				return errors.New("--check deve ser usado sozinho")
			}
			c := exec.Command(node, "-e", `const {DatabaseSync}=require('node:sqlite'); const d=new DatabaseSync(':memory:'); d.exec('CREATE TABLE t(x)'); d.close(); console.log('Runtime e SQLite OK: '+process.version)`)
			c.Stdout = os.Stdout
			c.Stderr = os.Stderr
			return c.Run()
		default:
			name, value, found := strings.Cut(a, "=")
			if !found || (name != "--port" && name != "--lan-port") {
				return fmt.Errorf("argumento desconhecido: %s", a)
			}
			n, e := strconv.Atoi(value)
			if e != nil || n < 1024 || n > 65535 {
				return errors.New("porta invalida")
			}
			if name == "--port" {
				port = n
			} else {
				lanPort = n
			}
		}
	}
	if !selected {
		fmt.Println("ChessKing Host | v0.4.2-dev\n1 - Somente neste computador (padrao)\n2 - Rede local privada (colaboracao e visualizacao)\n0 - Sair")
		fmt.Print("Escolha [1]: ")
		line, e := bufio.NewReader(os.Stdin).ReadString('\n')
		if e != nil && line == "" {
			return e
		}
		switch strings.TrimSpace(line) {
		case "", "1":
		case "2":
			lan = true
		case "0":
			return nil
		default:
			return errors.New("opcao invalida")
		}
	}
	if lan {
		fmt.Println("Use apenas uma rede privada confiavel. HTTP nao e criptografado.")
	}
	if lan && port == lanPort {
		return errors.New("use portas distintas")
	}
	address := fmt.Sprintf("http://127.0.0.1:%d", port)
	ports := []string{fmt.Sprintf("127.0.0.1:%d", port)}
	if lan {
		ports = append(ports, fmt.Sprintf("0.0.0.0:%d", lanPort))
	}
	for _, p := range ports {
		l, e := net.Listen("tcp4", p)
		if e != nil {
			return fmt.Errorf("porta ocupada ou indisponivel: %s (%w)", p, e)
		}
		_ = l.Close()
	}
	args := []string{server, "--port", strconv.Itoa(port)}
	if lan {
		args = append(args, "--lan", "--lan-port", strconv.Itoa(lanPort))
	}
	c := exec.Command(node, args...)
	c.Dir = root
	c.Stdin = os.Stdin
	c.Stdout = os.Stdout
	c.Stderr = os.Stderr
	// Both processes share a console. Node handles Ctrl+C and closes SQLite; the launcher waits.
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt)
	defer signal.Stop(sig)
	if e := c.Start(); e != nil {
		return e
	}
	done := make(chan error, 1)
	go func() { done <- c.Wait() }()
	if !noBrowser {
		client := http.Client{Timeout: 500 * time.Millisecond, Transport: &http.Transport{Proxy: nil}}
		deadline := time.NewTimer(12 * time.Second)
		ticker := time.NewTicker(250 * time.Millisecond)
		defer deadline.Stop()
		defer ticker.Stop()
		ready := false
	waitReady:
		for {
			select {
			case e := <-done:
				return e
			case <-sig:
				break waitReady
			case <-deadline.C:
				fmt.Println("Abra manualmente", address, "quando o servidor estiver pronto.")
				break waitReady
			case <-ticker.C:
				r, e := client.Get(address + "/api/v1/health")
				if e == nil {
					r.Body.Close()
					if r.StatusCode == 200 {
						ready = true
						break waitReady
					}
				}
			}
		}
		if ready {
			if e := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", address).Start(); e != nil {
				fmt.Println("Abra manualmente", address)
			}
		}
	}
	fmt.Println("Para encerrar com seguranca, pressione Ctrl+C nesta janela.")
	for {
		select {
		case e := <-done:
			return e
		case <-sig: /* Node receives the same console interrupt. */
		}
	}
}
