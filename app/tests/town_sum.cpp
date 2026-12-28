// Prints the checksum of a town: town_sum <code> <people> <ticks>.
#include <cstdio>
#include <cstdlib>

#include "city.h"

int main(int argc, char *argv[]) {
    if (argc != 4)
        return 2;
    City city(argv[1], std::atoi(argv[2]));
    city.run(std::atoi(argv[3]));
    std::printf("%x\n", city.checksum());
}
