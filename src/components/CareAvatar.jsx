import React from 'react';
import {avatarAsset,avatarVariant} from '../lib/ageAvatar';
export {exactAge,ageRange,avatarOptions,avatarVariant,avatarChoices} from '../lib/ageAvatar';
export const genderOptions=[['','Not provided'],['male','Male'],['female','Female'],['other','Other'],['prefer_not_to_say','Prefer not to say']];
export function characterAsset(props){return import.meta.env.BASE_URL+avatarAsset(props)}
export function CareCharacter(props){return <img className={props.className||'care-character'} data-avatar-variant={avatarVariant(props)} src={characterAsset(props)} alt="" aria-hidden="true" decoding="async" fetchPriority="high"/>}
export default function CareAvatar({role='patient',name='',size=56,className='',gender,date_of_birth,avatar_variant}){
 const props={role,gender,date_of_birth,avatar_variant},variant=avatarVariant(props);
 return <span className={`care-avatar-photo ${className}`} style={{width:size,height:size}} role="img" aria-label={name?name+' avatar':variant.replaceAll('_',' ')+' avatar'} data-avatar-variant={variant}><img src={characterAsset(props)} alt="" className={variant==='doctor_female'?'doctor-face':''} decoding="async"/></span>
}
