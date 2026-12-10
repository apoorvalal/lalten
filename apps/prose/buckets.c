// MurmurHash3 x86-32, seed zero. Match sklearn's unsigned counts with
// absolute signed hash indices. A NUL separates UTF-8 words and word pairs.
#include <stdint.h>
#include <stddef.h>
static inline uint32_t rotate(uint32_t x, int k) { return (x << k) | (x >> (32-k)); }
static inline uint32_t mix(uint32_t k) { return rotate(k*0xcc9e2d51u,15)*0x1b873593u; }
void buckets(const unsigned char *s, size_t n, uint32_t *out) {
    size_t start=0;
    for (size_t j=0;j<n;j++) {
        if (s[j]) continue;
        uint32_t h=0, k=0;
        size_t i=start;
        for (;i+4<=j;i+=4) {
            k=s[i] | ((uint32_t)s[i+1]<<8) | ((uint32_t)s[i+2]<<16) | ((uint32_t)s[i+3]<<24);
            h=rotate(h^mix(k),13)*5+0xe6546b64u;
        }
        k=0;
        for (size_t t=i;t<j;t++) k|=(uint32_t)s[t]<<(8*(t-i));
        h^=mix(k);
        h^=(uint32_t)(j-start);
        h^=h>>16; h*=0x85ebca6bu; h^=h>>13; h*=0xc2b2ae35u; h^=h>>16;
        *out++=((h>>31)?0u-h:h)&32767u;
        start=j+1;
    }
}
