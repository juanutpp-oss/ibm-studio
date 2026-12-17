//! Art-Net 4 — pacote ArtDmx (OpCode 0x5000), enviado por UDP na porta 6454.

use std::net::{SocketAddr, UdpSocket};
use std::sync::Mutex;

pub const ARTNET_PORT: u16 = 6454;

/// Monta um pacote ArtDmx. `data` é truncado/preenchido para tamanho par entre 2 e 512.
pub fn build_artdmx(universe: u16, sequence: u8, data: &[u8]) -> Vec<u8> {
    let mut len = data.len().clamp(2, 512);
    if len % 2 == 1 {
        len += 1;
    }
    let mut pkt = Vec::with_capacity(18 + len);
    pkt.extend_from_slice(b"Art-Net\0");
    pkt.extend_from_slice(&[0x00, 0x50]); // OpCode little-endian
    pkt.extend_from_slice(&[0, 14]); // ProtVer
    pkt.push(sequence);
    pkt.push(0); // Physical
    pkt.push((universe & 0xff) as u8); // SubUni
    pkt.push(((universe >> 8) & 0x7f) as u8); // Net
    pkt.push(((len >> 8) & 0xff) as u8);
    pkt.push((len & 0xff) as u8);
    let mut payload = data.to_vec();
    payload.resize(len, 0);
    pkt.extend_from_slice(&payload);
    pkt
}

/// Remetente Art-Net reutilizável (um socket UDP com broadcast habilitado).
pub struct ArtNetSender {
    socket: UdpSocket,
    seq: Mutex<u8>,
}

impl ArtNetSender {
    pub fn new() -> std::io::Result<Self> {
        let socket = UdpSocket::bind("0.0.0.0:0")?;
        socket.set_broadcast(true)?;
        Ok(Self { socket, seq: Mutex::new(1) })
    }

    pub fn send(&self, target_ip: &str, universe: u16, data: &[u8]) -> std::io::Result<usize> {
        let mut seq = self.seq.lock().unwrap();
        // Sequência 0 desativa o reordenamento no receptor; usamos 1..=255.
        *seq = if *seq == 255 { 1 } else { *seq + 1 };
        let pkt = build_artdmx(universe, *seq, data);
        let addr: SocketAddr = format!("{target_ip}:{ARTNET_PORT}")
            .parse()
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidInput, format!("{e}")))?;
        self.socket.send_to(&pkt, addr)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_is_correct() {
        let mut data = vec![0u8; 512];
        data[0] = 255;
        let p = build_artdmx(1, 7, &data);
        assert_eq!(&p[0..8], b"Art-Net\0");
        assert_eq!(&p[8..10], &[0x00, 0x50]);
        assert_eq!(p[11], 14);
        assert_eq!(p[12], 7);
        assert_eq!(p[14], 1);
        assert_eq!(((p[16] as usize) << 8) | p[17] as usize, 512);
        assert_eq!(p[18], 255);
        assert_eq!(p.len(), 530);
    }

    #[test]
    fn odd_length_is_padded() {
        let p = build_artdmx(0, 1, &[1, 2, 3]);
        assert_eq!(p[17], 4);
        assert_eq!(p.len(), 22);
    }

    #[test]
    fn sends_to_loopback() {
        let rx = UdpSocket::bind("127.0.0.1:0").unwrap();
        let port = rx.local_addr().unwrap().port();
        let tx = UdpSocket::bind("127.0.0.1:0").unwrap();
        tx.send_to(&build_artdmx(0, 1, &[9; 512]), ("127.0.0.1", port)).unwrap();
        let mut buf = [0u8; 600];
        let (n, _) = rx.recv_from(&mut buf).unwrap();
        assert_eq!(n, 530);
        assert_eq!(buf[18], 9);
    }
}
