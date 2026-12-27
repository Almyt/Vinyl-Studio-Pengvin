// Vinyl Studio read-only Linux adaptation of VinylStudio's COMETv1 layer format.
// Cryptographic validation is performed by VinylBridge verify-layers before mount.
#pragma once
#include <algorithm>
#include <array>
#include <cerrno>
#include <cstdint>
#include <cstring>
#include <fcntl.h>
#include <filesystem>
#include <fstream>
#include <limits>
#include <stdexcept>
#include <string>
#include <sys/stat.h>
#include <unistd.h>
#include <vector>

namespace vinyl {
namespace fs=std::filesystem;
inline constexpr std::array<const char*,4> targets{"packs.rpf","data/ttdb/vehicles/ttdb_vehicles_loose_1_1.ttpf","pack/story000/story000.rpf","data.rpf"};
inline constexpr std::array<const char*,4> fragments{"shop.smr","paint.smr","story.smr","text.smr"};
inline constexpr std::array<uint32_t,4> kinds{0,2,3,4};
inline void exact(std::istream& f,void*p,size_t n){
    if(n && !f.read((char*)p,n))throw std::runtime_error("Truncated layer");
}
inline uint64_t le(std::istream&f,int n) {
    unsigned char b[8];exact(f,b,n);uint64_t v=0;
    for(int i=0;i<n;i++)v|=uint64_t(b[i])<<(8*i);
    return v;
}
struct Span {uint64_t at;std::vector<char> body;};
struct Layer {
    uint64_t original=0,visible=0;
    struct timespec modified{};
    std::vector<Span> spans;
    static Layer load(const fs::path& patch,const fs::path& file,uint32_t kind){
        auto sz=fs::file_size(patch);
        if(sz<88||sz>160ull*1024*1024)throw std::runtime_error("Invalid layer size");
        std::ifstream f(patch,std::ios::binary);
        char magic[8];exact(f,magic,8);
        if(std::memcmp(magic,"COMETv1\0",8)||le(f,4)!=kind)throw std::runtime_error("Wrong layer target");
        auto count=le(f,4);if(!count||count>2048)throw std::runtime_error("Invalid span count");
        Layer l;l.original=le(f,8);l.visible=l.original;
        struct stat st{},pst{};
        if(lstat(file.c_str(),&st)||!S_ISREG(st.st_mode)||uint64_t(st.st_size)!=l.original||l.original<65536)
            throw std::runtime_error("Source file does not match generation: "+file.string());
        if(lstat(patch.c_str(),&pst)||!S_ISREG(pst.st_mode))throw std::runtime_error("Invalid layer path");
        l.modified=pst.st_mtim;
        // Layer::load in VinylBridge authenticates the header, every preimage,
        // and the full layer body. Here recheck bounds for safe read handling.
        char digest[32];exact(f,digest,32);
        uint64_t last=0;
        for(uint64_t i=0;i<count;i++){
            uint64_t pos=le(f,8),n=le(f,4);exact(f,digest,32);
            auto remain=sz-uint64_t(f.tellg());
            if(!n||remain<32||n>remain-32||pos<last||pos>std::max(l.original,last)||
               pos>UINT64_MAX-n||(kind!=2&&pos+n>l.original)||pos+n>uint64_t(INT64_MAX))
                throw std::runtime_error("Invalid layer span");
            Span span{pos,std::vector<char>(size_t(n))};exact(f,span.body.data(),size_t(n));
            l.spans.push_back(std::move(span));last=pos+n;
        }
        exact(f,digest,32);
        if(f.peek()!=EOF)throw std::runtime_error("Unexpected layer padding");
        l.visible=std::max(last,l.original);
        return l;
    }
    void apply(uint64_t at,char* out,size_t count)const{
        auto i=std::partition_point(spans.begin(),spans.end(),[at](const Span&s){return s.at+s.body.size()<=at;});
        uint64_t end=at+count;
        for(;i!=spans.end()&&i->at<end;++i){
            auto start=std::max(at,i->at);
            auto n=std::min(end,i->at+i->body.size())-start;
            std::memcpy(out+start-at,i->body.data()+start-i->at,n);
        }
    }
};
inline ssize_t read_file(int fd,const Layer* layer,char* buf,size_t n,off_t off){
    if(off<0)return -EINVAL;
    uint64_t at=uint64_t(off);
    if(!n)return 0;
    if(!layer){
        ssize_t got;do{got=pread(fd,buf,n,off);}while(got<0&&errno==EINTR);
        return got<0?-errno:got;
    }
    if(at>=layer->visible)return 0;
    n=size_t(std::min<uint64_t>(n,layer->visible-at));
    size_t original_part=size_t(std::min<uint64_t>(n, at<layer->original?layer->original-at:0));
    size_t done=0;
    while(done<original_part){
        ssize_t got=pread(fd,buf+done,original_part-done,off_t(at+done));
        if(got<0){if(errno==EINTR)continue;return -errno;}
        if(!got)return -EIO; // source unexpectedly shortened: do not mask it
        done+=size_t(got);
    }
    if(n>done)std::memset(buf+done,0,n-done);
    layer->apply(at,buf,n);
    return ssize_t(n);
}
}
