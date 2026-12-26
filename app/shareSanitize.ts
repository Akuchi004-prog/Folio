import DOMPurify from "dompurify";
const permittedStyles = new Set(["color","background-color","font-size","font-weight","font-style","font-family","text-decoration","text-align","text-decoration-line"]);
export function sanitizeShareWriting(html:string) {
  const cleaned=DOMPurify.sanitize(html,{
    ALLOWED_TAGS:["br","b","i","u","strong","em","font","div","p","span","ul","ol","li","h2","h3","blockquote","hr","input"],
    ALLOWED_ATTR:["size","color","face","style","type","class","checked","aria-label","data-checklist","data-checked","data-checklist-id"],
    ALLOW_DATA_ATTR:false,
  });
  const container=document.createElement("div");
  container.innerHTML=cleaned;
  for(const node of container.querySelectorAll<HTMLElement>("[style]")){
    for(const name of Array.from(node.style)){
      const value=node.style.getPropertyValue(name);
      if(!permittedStyles.has(name)||/url\s*\(|expression\s*\(|@|var\s*\(/i.test(value))
        node.style.removeProperty(name);
    }
  }
  for (const input of container.querySelectorAll("input")){
    if(input.type!=="checkbox"){input.remove();continue;}
    input.disabled=true;
    input.removeAttribute("name");
  }
  return container.innerHTML;
}
