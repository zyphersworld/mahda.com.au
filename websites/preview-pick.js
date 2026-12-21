(function(){
  var form=document.getElementById("preview-pick");
  if(!form)return;
  var cards=document.querySelectorAll(".tpls .sw, .stack .page");
  function apply(){
    var brand=form.brand.value, accent=form.accent.value, font=form.font.value;
    cards.forEach(function(el){
      el.style.background=brand;
      el.style.color=accent;
      el.style.fontFamily=font;
    });
  }
  form.addEventListener("input",apply);
  form.addEventListener("change",apply);
  form.addEventListener("reset",function(){
    setTimeout(function(){
      cards.forEach(function(el){el.removeAttribute("style");});
    },0);
  });
})();
