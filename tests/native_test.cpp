#include "../native/pengvin_mod.h"
#include <cassert>
#include <filesystem>
#include <fstream>
#include <string>
#include <unistd.h>
#include <iostream>
namespace fs=std::filesystem;
extern "C" bool pengvin_mod_entry(const pengvin_host_api_t*,pengvin_mod_callbacks_t*);
static int calls,rollbacks,fail;
static std::string get(pengvin_utf8_t s){return {(const char*)s.data,s.len};}
static pengvin_utf8_t utf(const std::string&s){return {(const uint8_t*)s.data(),s.size()};}
static uint64_t overlay(uintptr_t,pengvin_utf8_t p,pengvin_utf8_t s){assert(fs::file_size(get(s))==8);assert(get(p).find(".rpf")!=std::string::npos||get(p).find(".ttpf")!=std::string::npos);++calls;return calls==fail?0:calls;}
static bool remove(uintptr_t,uint64_t){++rollbacks;return true;}
static void logger(uintptr_t,pengvin_log_level_t,pengvin_utf8_t s){std::cout<<get(s)<<"\n";}
int main(){
 fs::path mod=fs::temp_directory_path()/("vinyl-native-test-"+std::to_string(getpid()));
 fs::path view=fs::path("/dev/shm")/mod.filename();
 fs::create_directories(mod/"game");fs::create_directories(view);
 // Synthetic fixture uses another filesystem as a stand-in for FUSE. This is not a real host overlay.
 fs::create_directory_symlink(view,mod/"view");
 for(auto p:{"packs.rpf","data/ttdb/vehicles/ttdb_vehicles_loose_1_1.ttpf","pack/story000/story000.rpf","data.rpf"}){auto file=view/p;fs::create_directories(file.parent_path());std::ofstream(file)<<"01234567";}
 std::ofstream(mod/"active.txt")<<(mod/"game").string()<<"\nfixture\n8\n8\n8\n8\n";
 auto m=mod.string(),g=(mod/"game").string();pengvin_host_api_t host{};host.size=sizeof(host);host.abi_version=1;host.mod_dir=utf(m);host.data_dir=utf(m);host.title_dir=utf(g);host.files.overlay=overlay;host.files.remove=remove;host.log=logger;
 pengvin_mod_callbacks_t cb{};cb.size=sizeof(cb);
 assert(pengvin_mod_entry(&host,&cb)&&calls==4&&rollbacks==0);
 fs::rename(mod/"active.txt",mod/"saved.txt");
 calls=0;assert(pengvin_mod_entry(&host,&cb)&&calls==0);
 fs::rename(mod/"saved.txt",mod/"active.txt");
 calls=0;fail=3;assert(!pengvin_mod_entry(&host,&cb)&&calls==3&&rollbacks==2);
 host.size=offsetof(pengvin_host_api_t,files);assert(!pengvin_mod_entry(&host,&cb));
 fs::remove_all(mod);fs::remove_all(view);std::cout<<"PASS native mock: 4 registrations, refusal rollback, older ABI rejected\n";
}
