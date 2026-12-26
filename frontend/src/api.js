const base=(import.meta.env.VITE_API_URL || 'http://localhost:8080/api').replace(/\/$/,'');
export async function api(path,{token,method='GET',body,signal}={}) {
  let response;
  try {
    response=await fetch(base+path,{method,signal,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  } catch(e) { if(e.name==='AbortError') throw e; throw new Error('Could not connect to the server. Please retry.'); }
  let data;try{data=await response.json();}catch{data={};}
  if(!response.ok) {const err=new Error(data.error || 'Request failed. Please retry.');err.status=response.status;throw err;}
  return data;
}
export async function imageData(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Please choose a JPEG, PNG or WebP image.');
  if(file.size>12_000_000) throw new Error('Choose an image under 12 MB.');
  const bitmap=await createImageBitmap(file);
  try {
    const factor=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',0.84);
    if(data.length>2_000_000) data=canvas.toDataURL('image/jpeg',0.56);
    if(data.length>2_000_000) throw new Error('Image is too large after compression.');
    return data;
  } finally {bitmap.close();}
}
