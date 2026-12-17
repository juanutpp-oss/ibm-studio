//! Utilitários de rede: medição de latência até a mesa de som (conexão TCP).

use std::net::{TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

/// Tenta abrir uma conexão TCP e devolve o tempo em milissegundos.
pub fn tcp_ping(host: &str, port: u16, timeout: Duration) -> std::io::Result<u64> {
    let addr = (host, port)
        .to_socket_addrs()?
        .next()
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::NotFound, "endereço inválido"))?;
    let start = Instant::now();
    let stream = TcpStream::connect_timeout(&addr, timeout)?;
    let ms = start.elapsed().as_millis() as u64;
    drop(stream);
    Ok(ms.max(1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn pings_local_listener() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        assert!(tcp_ping("127.0.0.1", port, Duration::from_millis(500)).is_ok());
    }

    #[test]
    fn fails_on_closed_port() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        drop(l);
        assert!(tcp_ping("127.0.0.1", port, Duration::from_millis(300)).is_err());
    }
}
