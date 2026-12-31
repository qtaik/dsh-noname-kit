'use strict';
const MAX_BYTES=1024*1048576,MAX_AUTHORIZATION_MS=15*60000;
function supportsGameVersion(version){return ['1.11.5.2','1.11.6','1.11.7'].includes(version);}
function validGrantExpiry(expires,now=Date.now()){
 return Number.isSafeInteger(expires)&&Number.isSafeInteger(now)&&expires>now&&expires-now<=MAX_AUTHORIZATION_MS;
}
module.exports={MAX_BYTES,MAX_AUTHORIZATION_MS,validGrantExpiry,supportsGameVersion};
