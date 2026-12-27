#include "pengvin_mod.h"
#include <array>
#include <filesystem>
#include <fstream>
#include <string>
#include <stdexcept>
#include <sys/stat.h>
namespace fs=std::filesystem;
static constexpr std::array<const char*,4> paths={"packs.rpf","data/ttdb/vehicles/ttdb_vehicles_loose_1_1.ttpf","pack/story000/story000.rpf","data.rpf"};
static std::string get(pengvin_utf8_t a){return a.data?std::string((const char*)a.data,a.len):"";}
static pengvin_utf8_t utf(const std::string& s){return {(const uint8_t*)s.data(),s.size()};}
static void log(const pengvin_host_api_t*h,uint8_t l,const std::string&s){if(h->log)h->log(h->ctx,l,utf(s));}
extern "C" __attribute__((visibility("default"))) bool pengvin_mod_entry(const pengvin_host_api_t*h,pengvin_mod_callbacks_t*c){
    if(!h||!c||h->abi_version!=PENGVIN_MOD_ABI_VERSION||h->size<offsetof(pengvin_host_api_t,calls)||!h->files.overlay||!h->files.remove||c->size<sizeof(*c))return false;
    std::array<uint64_t,4> handles{};
    try{
        fs::path mod=get(h->data_dir);
        if(mod.empty())throw std::runtime_error("No mod data folder");
        fs::path view=mod/"view";
        if(!fs::exists(mod/"active.txt")){
            log(h,PENGVIN_LOG_INFO,"VINYL STUDIO: No published liveries.");
            return true;
        }
        fs::path title=fs::canonical(get(h->title_dir));
        std::ifstream f(mod/"active.txt");std::string original,gen;
        if(!std::getline(f,original)||!std::getline(f,gen)||fs::canonical(original)!=title)throw std::runtime_error("The configured game directory differs from the published library.");
        struct stat own{},mount{};
        if(stat(mod.c_str(),&own)||stat(view.c_str(),&mount)||own.st_dev==mount.st_dev)throw std::runtime_error("Vinyl Studio view is not mounted. Start its user service.");
        for(unsigned i=0;i<paths.size();++i){
            uint64_t expected=0;if(!(f>>expected)||!expected)throw std::runtime_error("Invalid generation metadata");
            auto file=view/paths[i];
            if(!fs::is_regular_file(fs::symlink_status(file))||fs::file_size(file)!=expected)throw std::runtime_error("Virtual archive not ready: "+file.string());
        }
        // Register at entry, before the title opens its archives. All sources are regular read-only
        // files inside this mod folder (served by FUSE). Register only these four names.
        for(unsigned i=0;i<paths.size();++i){
            auto source=(view/paths[i]).string();
            handles[i]=h->files.overlay(h->files.ctx,utf(paths[i]),utf(source));
            if(!handles[i])throw std::runtime_error(std::string("PengVIn refused overlay: ")+paths[i]);
        }
        log(h,PENGVIN_LOG_INFO,"VINYL STUDIO: native ABI 1.8: four archives registered, generation "+gen);
        return true;
    }catch(const std::exception&e){
        for(auto handle:handles)if(handle)h->files.remove(h->files.ctx,handle);
        log(h,PENGVIN_LOG_ERROR,std::string("VINYL STUDIO: ")+e.what());return false;
    }catch(...){for(auto handle:handles)if(handle)h->files.remove(h->files.ctx,handle);return false;}
}
