import ctypes as c,sys
from PIL import Image
z=c.CDLL('libzbar.so.0')
for name,out,args in [
 ('zbar_image_scanner_create',c.c_void_p,[]),('zbar_image_create',c.c_void_p,[]),
 ('zbar_image_set_format',None,[c.c_void_p,c.c_ulong]),('zbar_image_set_size',None,[c.c_void_p,c.c_uint,c.c_uint]),
 ('zbar_image_set_data',None,[c.c_void_p,c.c_void_p,c.c_ulong,c.c_void_p]),
 ('zbar_scan_image',c.c_int,[c.c_void_p,c.c_void_p]),('zbar_image_first_symbol',c.c_void_p,[c.c_void_p]),
 ('zbar_symbol_get_data',c.c_char_p,[c.c_void_p]),('zbar_image_destroy',None,[c.c_void_p]),('zbar_image_scanner_destroy',None,[c.c_void_p])]:
 f=getattr(z,name); f.restype=out; f.argtypes=args
im=Image.open(sys.argv[1]).convert('L'); data=c.create_string_buffer(im.tobytes())
image=z.zbar_image_create(); scanner=z.zbar_image_scanner_create()
z.zbar_image_set_format(image,int.from_bytes(b'Y800','little')); z.zbar_image_set_size(image,*im.size)
z.zbar_image_set_data(image,data,im.width*im.height,None)
assert z.zbar_scan_image(scanner,image)>=1, 'no QR code found'
value=z.zbar_symbol_get_data(z.zbar_image_first_symbol(image)).decode()
assert value=='https://rafaya.vamosx.workers.dev/', value
print(value)
z.zbar_image_destroy(image);z.zbar_image_scanner_destroy(scanner)
