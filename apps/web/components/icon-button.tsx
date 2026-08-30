import React from "react";
import { Button } from "@workspace/ui/components/button";

interface iIconButtonProps {
  children: React.ReactNode;
  className?: string;
}

const IconButton = ({ children, className }: iIconButtonProps) => {
  return (
    <Button variant={"ghost"} size={"icon"} className={className}>
      {children}
    </Button>
  );
};

export default IconButton;
