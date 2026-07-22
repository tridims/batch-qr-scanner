import QrScanner from "./QrScanner";

export default function Home() {
  return (
    <main className="wrap">
      <header>
        <h1>Batch QR Scanner</h1>
        <p>
          Decode QR codes from a batch of images. Decoding runs entirely in your
          browser via a WebAssembly engine. Nothing is uploaded.
        </p>
      </header>
      <QrScanner />
    </main>
  );
}
