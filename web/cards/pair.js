// 两张 PNG 已经压缩，按 ZIP 的 STORE 格式封装，避免浏览器拦截连续两次下载。
const crcTable = Uint32Array.from({length:256}, (_,v) => {
  for (let i=0; i<8; ++i) v = (v >>> 1) ^ ((v & 1) ? 0xedb88320 : 0);
  return v;
});

export async function zip(files) {
  const parts = [], directory = [];
  let offset = 0, size = 0;
  for (const [filename, blob] of files) {
    const name = new TextEncoder().encode(filename);
    let crc = 0xffffffff;
    for (const b of new Uint8Array(await blob.arrayBuffer())) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0,0x04034b50,true);
    header.setUint16(4,20,true);
    header.setUint16(6,0x800,true);
    header.setUint16(12,33,true); // 1980-01-01
    header.setUint32(14,~crc,true);
    header.setUint32(18,blob.size,true);
    header.setUint32(22,blob.size,true);
    header.setUint16(26,name.length,true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0,0x02014b50,true);
    entry.setUint16(4,20,true);
    new Uint8Array(entry.buffer,6).set(new Uint8Array(header.buffer,4));
    entry.setUint32(42,offset,true);
    parts.push(header,name,blob);
    directory.push(entry,name);
    size += 46 + name.length;
    offset += 30 + name.length + blob.size;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);
  end.setUint16(10,files.length,true);
  end.setUint32(12,size,true);
  end.setUint32(16,offset,true);
  return new Blob([...parts,...directory,end],{type:'application/zip'});
}
