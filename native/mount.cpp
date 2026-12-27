#define FUSE_USE_VERSION 31
#include <fuse3/fuse.h>
#include "layers.hpp"
#include <dirent.h>
#include <sys/statvfs.h>
#include <iostream>
#include <memory>

using namespace vinyl;
namespace {
fs::path game;
std::array<Layer,4> layers;
const Layer* which(const char* path) {
    std::string p(path);
    for(size_t i=0;i<targets.size();i++)if(p=="/"+std::string(targets[i]))return &layers[i];
    return nullptr;
}
std::string source(const char* path){
    fs::path relative=std::string(path).substr(1);
    // FUSE supplies normalized absolute paths; refuse traversal nevertheless.
    for(const auto& part:relative)if(part==".."||part==".")return {};
    return (game/relative).string();
}
struct Handle{int fd;const Layer* layer;};
int attributes(const char* path,struct stat*st,struct fuse_file_info*){
    auto p=source(path);if(p.empty())return -EINVAL;
    if(lstat(p.c_str(),st)<0)return -errno;
    if(auto l=which(path)){
        st->st_size=off_t(l->visible);
        st->st_blocks=blkcnt_t((l->visible+511)/512);
        st->st_mtim=l->modified;st->st_ctim=l->modified;
    }
    st->st_mode &= ~0222; // read-only view, not a permission change to the original
    return 0;
}
int listing(const char*path,void*buf,fuse_fill_dir_t fill,off_t,
            struct fuse_file_info*,enum fuse_readdir_flags){
    auto p=source(path);if(p.empty())return -EINVAL;
    auto d=opendir(p.c_str());if(!d)return -errno;
    while(true){
        errno=0;auto e=readdir(d);
        if(!e){int result=-errno;closedir(d);return result;}
        if(fill(buf,e->d_name,nullptr,0,fuse_fill_dir_flags(0)))break;
    }
    closedir(d);return 0;
}
int link_target(const char*path,char*buf,size_t n){
    if(!n)return -EINVAL;
    auto p=source(path);if(p.empty())return -EINVAL;
    ssize_t got=readlink(p.c_str(),buf,n-1);
    if(got<0)return -errno;
    buf[got]=0;return 0;
}
int start_read(const char*path,struct fuse_file_info*fi){
    if((fi->flags&O_ACCMODE)!=O_RDONLY||fi->flags&(O_CREAT|O_TRUNC|O_APPEND))return -EROFS;
    auto p=source(path);if(p.empty())return -EINVAL;
    int fd=open(p.c_str(),O_RDONLY|O_CLOEXEC);if(fd<0)return -errno;
    struct stat st{};if(fstat(fd,&st)<0){int e=errno;close(fd);return -e;}
    if(!S_ISREG(st.st_mode)){close(fd);return -EINVAL;}
    const auto* l=which(path);
    if(l&&uint64_t(st.st_size)!=l->original){close(fd);return -EIO;}
    auto h=new(std::nothrow) Handle{fd,l};if(!h){close(fd);return -ENOMEM;}
    fi->fh=reinterpret_cast<uint64_t>(h);fi->keep_cache=1;
    return 0;
}
int read_data(const char*,char*buf,size_t n,off_t off,struct fuse_file_info*fi){
    auto h=reinterpret_cast<Handle*>(fi->fh);
    if(!h)return -EBADF;
    auto result=read_file(h->fd,h->layer,buf,n,off);
    return int(result);
}
int finish_read(const char*,struct fuse_file_info*fi){
    auto h=reinterpret_cast<Handle*>(fi->fh);if(h){close(h->fd);delete h;}
    return 0;
}
int space(const char*,struct statvfs*st){if(statvfs(game.c_str(),st)<0)return -errno;st->f_flag|=ST_RDONLY;return 0;}
}
int main(int argc,char**argv){
    try{
        if(argc==2 && std::string(argv[1])=="--check"){
            std::cout<<"FUSE runtime "<<fuse_version()<<"\n";
            return 0;
        }
        if(argc!=4)throw std::runtime_error("Usage: mount-overlay GAME GENERATION MOUNTPOINT");
        game=fs::canonical(argv[1]);auto set=fs::canonical(argv[2]);
        auto mount=fs::canonical(argv[3]);
        if(game==mount||mount.string().rfind(game.string()+"/",0)==0||game.string().rfind(mount.string()+"/",0)==0)
            throw std::runtime_error("Mountpoint must be separate from the original game");
        if(!fs::is_empty(mount))throw std::runtime_error("Mountpoint must be empty");
        for(size_t i=0;i<layers.size();i++)layers[i]=Layer::load(set/fragments[i],game/targets[i],kinds[i]);
        fuse_operations ops{};ops.getattr=attributes;ops.readdir=listing;ops.readlink=link_target;
        ops.open=start_read;ops.read=read_data;ops.release=finish_read;ops.statfs=space;
        // Foreground, read-only, cached, multithreaded FUSE. No allow_other or root access.
        std::string ms=mount.string();char* args[]={argv[0],const_cast<char*>("-f"),const_cast<char*>("-o"),const_cast<char*>("ro,fsname=VinylStudio,auto_cache"),ms.data(),nullptr};
        std::cout<<"Mounting read-only game view: "<<ms<<std::endl;
        return fuse_main(5,args,&ops,nullptr);
    }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}
}
